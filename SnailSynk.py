# SnailSynk.py - Web Layer and Server Runner for SnailSynk

import os
import sys
import socket
import logging
import io
import base64
import platform
import subprocess
from pathlib import Path
from urllib.parse import unquote

from flask import (Flask, request, redirect, url_for, render_template,
                   send_from_directory, flash, jsonify, Response)
from flask_socketio import SocketIO, emit
from werkzeug.utils import secure_filename

import qrcode
from rich.console import Console
from rich.panel import Panel
from rich.text import Text
from rich.logging import RichHandler
from rich.rule import Rule

from Backbone import (FileManager, ContentManager,
                      log_history, PYCLIP_AVAILABLE)

# --- Initial Setup with Rich ---
console = Console()

logging.basicConfig(level=logging.CRITICAL) 

logging.getLogger('werkzeug').setLevel(logging.WARNING)

# Create a dedicated logger for our application's history
history_logger = logging.getLogger('history')
history_logger.setLevel(logging.INFO)
history_logger.addHandler(RichHandler(console=console, show_path=False, show_level=False, show_time=True, markup=True))
history_logger.propagate = False


APP_DIR_NAME = "SnailSynk"
FILES_SUBDIR_NAME = "files"
try:
    downloads_dir = Path.home() / "Downloads"
    files_folder_path = downloads_dir / APP_DIR_NAME / FILES_SUBDIR_NAME
    files_folder_path.mkdir(parents=True, exist_ok=True)
except Exception as e:
    console.log(f"[bold red]FATAL: Could not find or create the app directory in Downloads: {e}[/bold red]")
    sys.exit(1)

app = Flask(__name__)
app.secret_key = os.environ.get('FLASK_SECRET_KEY', os.urandom(24))
app.config['FILES_FOLDER'] = str(files_folder_path)
socketio = SocketIO(app)

file_manager = FileManager(app.config['FILES_FOLDER'])
content_manager = ContentManager()


# --- Main Execution Helpers ---
def get_local_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(('8.8.8.8', 1))
        ip_address = s.getsockname()[0]
    except Exception:
        ip_address = '127.0.0.1'
    finally:
        s.close()
    return ip_address

def get_current_ssid():
    try:
        system = platform.system()
        if system == 'Windows':
            output = subprocess.check_output("netsh wlan show interfaces", shell=True, stderr=subprocess.DEVNULL, text=True)
            for line in output.split('\n'):
                if "SSID" in line and ":" in line:
                    return line.split(":")[1].strip()
        elif system == 'Darwin':
            output = subprocess.check_output("/System/Library/PrivateFrameworks/Apple80211.framework/Versions/Current/Resources/airport -I", shell=True, stderr=subprocess.DEVNULL, text=True)
            for line in output.split('\n'):
                if "SSID" in line and ":" in line:
                    return line.split(":")[1].strip()
        elif system == 'Linux':
            output = subprocess.check_output("iwgetid -r", shell=True, stderr=subprocess.DEVNULL, text=True)
            return output.strip()
    except (subprocess.CalledProcessError, FileNotFoundError):
        logging.warning("Could not determine Wi-Fi SSID.")
        return None
    return None

# --- Web Framework Layer (Routes and Event Handlers) ---
@app.before_request
def log_page_access():
    ignored_paths = ('/static/', '/api/', '/favicon.ico', '/socket.io/')
    if request.path.startswith(ignored_paths): return
    remote_ip = request.remote_addr
    ip_color = "yellow" if remote_ip != "127.0.0.1" else "cyan"
    log_history("Page Accessed", f"from [{ip_color}]{remote_ip}[/] -> {request.path}")

@app.route('/')
def index():
    try:
        files = file_manager.list_files()
    except Exception:
        files = []
        flash("Error listing files. Check server logs for details.", "error")
    return render_template('index.html', files=files, server_ip=get_local_ip(), current_ssid=get_current_ssid())

@app.route('/upload', methods=['POST'])
def upload_file():
    if 'file' not in request.files:
        if request.headers.get('X-Requested-With') == 'XMLHttpRequest':
            return jsonify(success=False, error='No file part in the request.'), 400
        flash('No file part in the request.', 'warning')
        return redirect(url_for('index'))

    uploaded_files = request.files.getlist('file')
    success_msgs, error_msgs = file_manager.save_uploaded_files(uploaded_files, request.remote_addr)

    for msg in success_msgs: flash(msg, 'success')
    for msg in error_msgs: flash(msg, 'error')

    if request.headers.get('X-Requested-With') == 'XMLHttpRequest':
        if error_msgs:
            return jsonify(success=False, error=error_msgs[0])
        return jsonify(success=True, message=success_msgs[0] if success_msgs else "Upload complete.")
    
    return redirect(url_for('index'))

@app.route('/files/<path:filename>', methods=['GET'])
def download_file(filename):
    decoded_filename = unquote(filename)
    full_path = os.path.join(app.config['FILES_FOLDER'], decoded_filename)
    
    if not os.path.isfile(full_path):
        flash(f"File '{decoded_filename}' not found for download.", "error")
        logging.warning(f"Download attempt failed, file not found: {full_path}")
        return redirect(url_for('index'), code=404)
        
    remote_ip = request.remote_addr
    ip_color = "yellow" if remote_ip != "127.0.0.1" else "cyan"
    log_history("File Downloaded", f"'{decoded_filename}' by [{ip_color}]{remote_ip}[/]")
    return send_from_directory(
        app.config['FILES_FOLDER'], decoded_filename, as_attachment=True
    )

@app.route('/download_selected', methods=['POST'])
def download_selected_files():
    selected_filenames = request.form.getlist('selected_files')
    if not selected_filenames:
        flash("No files selected for download.", "warning")
        return redirect(url_for('index'))
    memory_file, skipped = file_manager.zip_selected_files(selected_filenames, request.remote_addr)
    for filename in skipped:
        flash(f"Warning: File '{filename}' was not found and was skipped.", "warning")
    return Response(memory_file, mimetype='application/zip', headers={'Content-Disposition': 'attachment;filename="SnailSynk_Selected_Files.zip"'})

# --- API and WebSocket Routes ---
@app.route('/api/qr_code', methods=['POST'])
def generate_qr_code():
    data = request.get_json()
    if not data or 'type' not in data:
        return jsonify(success=False, error="Invalid request."), 400
    qr_data_string = ""
    qr_type = data.get('type')
    if qr_type == 'ip':
        qr_data_string = f"http://{get_local_ip()}:5000"
    elif qr_type == 'wifi':
        ssid = data.get('ssid')
        password = data.get('password')
        if not ssid:
            return jsonify(success=False, error="SSID is required for Wi-Fi QR code."), 400
        qr_data_string = f"WIFI:T:WPA;S:{ssid};P:{password};;"
    else:
        return jsonify(success=False, error="Invalid QR code type requested."), 400
    try:
        img = qrcode.make(qr_data_string)
        buf = io.BytesIO()
        img.save(buf, format='PNG')
        encoded_img = base64.b64encode(buf.getvalue()).decode('utf-8')
        return jsonify(success=True, image=f"data:image/png;base64,{encoded_img}")
    except Exception as e:
        logging.error(f"Failed to generate QR code for type '{qr_type}': {e}")
        return jsonify(success=False, error="Failed to generate QR code on the server."), 500

@app.route('/api/preview/<path:filename>')
def get_image_preview(filename):
    unquoted_filename = unquote(filename)
    b64_data = file_manager.get_image_preview_b64(unquoted_filename)
    if b64_data:
        return jsonify(success=True, data=b64_data)
    else:
        return jsonify(success=False, error="File is not a supported image or could not be found."), 404

@app.route('/api/shared-text', methods=['GET'])
def get_shared_text(): return jsonify(success=True, text=content_manager.get_shared_text())

@app.route('/api/shared-text', methods=['POST'])
def update_shared_text():
    data = request.get_json()
    if data is None or 'text' not in data: return jsonify(success=False, error="Invalid request: Missing 'text' field."), 400
    updated_text = content_manager.update_shared_text(data['text'], request.remote_addr)
    socketio.emit('text_updated', {'text': updated_text})
    return jsonify(success=True, message="Shared text updated.")

@app.route('/api/copy-text', methods=['POST'])
def copy_text_to_clipboard():
    success, message = content_manager.copy_buffer_to_clipboard()
    return jsonify(success=success, error=None if success else message), 200 if success else 500

@app.route('/api/pins', methods=['POST'])
def add_pin():
    data = request.get_json()
    text_to_pin = data.get('text', '') if data else ''
    updated_pins, error = content_manager.add_pin(text_to_pin, request.remote_addr)
    if error: return jsonify(success=False, error=error), 400
    socketio.emit('pins_updated', {'pins': updated_pins})
    return jsonify(success=True, pins=updated_pins)

@app.route('/api/pins/<pin_id>', methods=['DELETE'])
def delete_pin(pin_id):
    updated_pins, error = content_manager.delete_pin(pin_id, request.remote_addr)
    if error: return jsonify(success=False, error=error), 404
    socketio.emit('pins_updated', {'pins': updated_pins})
    return jsonify(success=True, pins=updated_pins)

@socketio.on('connect')
def handle_connect():
    remote_ip = request.remote_addr
    ip_color = "yellow" if remote_ip != "127.0.0.1" else "cyan"
    log_history("Client Connected", f"[{ip_color}]{remote_ip}[/] via WebSocket")
    emit('pins_updated', {'pins': content_manager.get_pins()})


# --- Main Execution ---

if __name__ == '__main__':
    local_ip = get_local_ip()
    clipboard_status = (
        Text("Enabled", style="bold green") if PYCLIP_AVAILABLE 
        else Text("Disabled (pyperclip not installed)", style="bold yellow")
    )
    
    info_text = Text(justify="center")
    info_text.append("© 2025 YawnByte. All rights reserved.\n", style="bright_black")
    info_text.append("Clipboard Support: ", style="default")
    info_text.append(clipboard_status)

    panel_content = f"""
[bold]Access from this computer:[/] [cyan]http://localhost:5000[/]
[bold]Access from other devices:[/] [cyan]http://{local_ip}:5000[/]
    """

    console.print(Panel(info_text, title="[bold #946eeA]SnailSynk[/]", subtitle="[#9e82b4]v1.0[/]", border_style="magenta"))
    console.print(Panel(panel_content.strip(), title="[bold #62A0EA]Access Points[/]", border_style="blue"))
    console.print(Rule("[bold white]Application Log[/]", style="white"))

    # STEP 2: CHANGE THIS LINE BACK
    # socketio.run() will automatically use eventlet if it's installed,
    # giving you a production-ready, compatible server.
    socketio.run(app, host='0.0.0.0', port=5000)