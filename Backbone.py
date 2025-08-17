# Backbone.py - Core Application Logic for SnailSynk
import os
import sys
import io
import base64
import zipfile
import logging
from pathlib import Path
from datetime import datetime
from urllib.parse import quote
from werkzeug.utils import secure_filename

# --- Pyperclip (Clipboard) Import ---
try:
    import pyperclip
    PYCLIP_AVAILABLE = True
except ImportError:
    PYCLIP_AVAILABLE = False

# --- History Logger Utility ---
history_logger = logging.getLogger('history')
last_log_action = None

# MODIFIED: This function now uses Rich markup for colors
def log_history(action, details):
    """
    Logs an action to the terminal history, adding a divider
    only when the action type changes.
    """
    global last_log_action
    
    # Define colors for different actions for better readability
    action_colors = {
        "File Uploaded": "green",
        "File Downloaded": "cyan",
        "Files Downloaded": "cyan",
        "Page Accessed": "magenta",
        "Client Connected": "bright_blue",
        "Buffer Cleared": "yellow",
        "Buffer Updated": "yellow",
        "Message Pinned": "blue",
        "Message Unpinned": "red",
    }
    action_color = action_colors.get(action, "white")

    if action != last_log_action:
        if last_log_action is not None:
            # Use a dim style for less intrusive dividers
            history_logger.info("[dim]----------------------------------------------------[/dim]")
        last_log_action = action
        
    # Format the string with Rich's markup syntax
    action_str = f"[{action_color}]{action}:[/]".ljust(32)
    log_message = f"{action_str} {details}"
    history_logger.info(log_message)


class FileManager:
    """Handles all file-related operations."""
    def __init__(self, files_folder):
        if not files_folder or not os.path.isdir(files_folder):
            raise ValueError("Invalid files_folder provided to FileManager.")
        self.files_folder = files_folder
        self.supported_image_extensions = {'.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.bmp'}

    def _generate_unique_filename(self, file_path):
        """
        Checks if a file exists. If so, appends a counter like '(1)' to the
        filename until a unique name is found.
        """
        if not os.path.exists(file_path):
            return file_path
        
        directory, filename = os.path.split(file_path)
        name, ext = os.path.splitext(filename)
        
        counter = 1
        while True:
            new_name = f"{name} ({counter}){ext}"
            new_path = os.path.join(directory, new_name)
            
            if not os.path.exists(new_path):
                return new_path
            counter += 1

    def list_files(self):
        """Returns a sorted list of file data for the template."""
        files = []
        try:
            raw_files = os.listdir(self.files_folder)
            file_names = sorted([f for f in raw_files if os.path.isfile(os.path.join(self.files_folder, f)) and not f.startswith('.')])
            for file_name in file_names:
                files.append({'name': file_name, 'encoded_name': quote(file_name)})
        except Exception as e:
            logging.error(f"Error listing files in {self.files_folder}: {e}")
            raise
        return files

    # MODIFIED: Pass remote_addr to log the source IP
    def save_uploaded_files(self, uploaded_files, remote_addr):
        success_messages = []
        error_messages = []
        uploaded_count = 0
        ip_color = "yellow" if remote_addr != "127.0.0.1" else "cyan"

        if not uploaded_files or all(f.filename == '' for f in uploaded_files):
            return [], ['No files selected for uploading.']

        for file in uploaded_files:
            if not file or file.filename == '':
                continue
            
            original_filename = file.filename
            
            if not secure_filename(original_filename):
                logging.warning(f"An invalid filename was provided and rejected: {original_filename}")
                error_messages.append(f'Filename "{original_filename}" is not allowed.')
                continue

            file_path = os.path.join(self.files_folder, original_filename)
            unique_path = self._generate_unique_filename(file_path)
            final_filename = os.path.basename(unique_path)

            try:
                file.save(unique_path)
                # MODIFIED: Log includes the source IP
                log_history("File Uploaded", f"'{final_filename}' from [{ip_color}]{remote_addr}[/]")
                
                if final_filename == original_filename:
                    success_messages.append(f'File "{original_filename}" uploaded successfully.')
                else:
                    success_messages.append(f'File "{original_filename}" was renamed to "{final_filename}" to avoid overwriting.')
                
                uploaded_count += 1
            except Exception as e:
                error_messages.append(f'Error saving file "{original_filename}". Check server logs.')
                logging.error(f'Error saving file {unique_path}: {e}')
        
        if uploaded_count == 0 and any(f.filename for f in uploaded_files if f):
             error_messages.append('No files were successfully uploaded.')

        return success_messages, error_messages


    def zip_selected_files(self, filenames, remote_addr):
        memory_file = io.BytesIO()
        skipped_files = []
        ip_color = "yellow" if remote_addr != "127.0.0.1" else "cyan"

        with zipfile.ZipFile(memory_file, 'w', zipfile.ZIP_DEFLATED) as zipf:
            for filename in filenames:
                full_path = os.path.join(self.files_folder, filename)
                if os.path.isfile(full_path):
                    zipf.write(full_path, arcname=filename)
                else:
                    logging.warning(f"File not found during zipping and was skipped: {full_path}")
                    skipped_files.append(filename)
        memory_file.seek(0)
        # MODIFIED: Log includes the source IP
        log_history("Files Downloaded", f"'SnailSynk_Selected_Files.zip' by [{ip_color}]{remote_addr}[/]")
        return memory_file, skipped_files

    def get_image_preview_b64(self, filename):
        """
        Reads an image file and returns it as a Base64 encoded data URI.
        """
        _, extension = os.path.splitext(filename)
        if extension.lower() not in self.supported_image_extensions:
            return None

        file_path = os.path.join(self.files_folder, filename)
        if not os.path.abspath(file_path).startswith(os.path.abspath(self.files_folder)):
            logging.warning(f"Attempted path traversal for preview: {filename}")
            return None
        
        if not os.path.isfile(file_path):
            logging.warning(f"Preview requested for non-existent file: {file_path}")
            return None

        try:
            with open(file_path, "rb") as image_file:
                encoded_string = base64.b64encode(image_file.read()).decode('utf-8')
            mime_type = f"image/{extension.lower().lstrip('.').replace('jpg', 'jpeg')}"
            if extension.lower() == '.svg':
                mime_type = 'image/svg+xml'
            return f"data:{mime_type};base64,{encoded_string}"
        except Exception as e:
            logging.error(f"Could not read and encode image file for preview '{file_path}': {e}")
            return None


class ContentManager:
    """Manages all text content: the shared buffer and pinned messages."""
    def __init__(self, pin_limit=5):
        self.shared_text = ""
        self.pins = []
        self.limit = pin_limit

    # --- Shared Text Methods ---
    def get_shared_text(self): return self.shared_text

    def update_shared_text(self, new_text, remote_addr):
        self.shared_text = str(new_text)
        ip_color = "yellow" if remote_addr != "127.0.0.1" else "cyan"
        details = f"by [{ip_color}]{remote_addr}[/], length: {len(self.shared_text)}"
        log_history("Buffer Cleared" if not self.shared_text else "Buffer Updated", details)
        return self.shared_text

    def copy_buffer_to_clipboard(self):
        if not PYCLIP_AVAILABLE:
            msg = "Clipboard functionality unavailable on server (pyperclip not installed)."
            logging.error(msg)
            return False, msg
        try:
            pyperclip.copy(self.shared_text)
            return True, "Text copied to server clipboard."
        except Exception as e:
            logging.error(f"Failed to copy text to server clipboard: {e}")
            return False, str(e)

    # --- Pinned Messages Methods ---
    def get_pins(self): return self.pins

    def add_pin(self, text, remote_addr):
        if len(self.pins) >= self.limit: return None, f"Pin limit of {self.limit} reached."
        if not text or not text.strip(): return None, "Cannot pin empty text."
        new_pin = {'id': str(datetime.now().timestamp()), 'text': text}
        self.pins.append(new_pin)
        ip_color = "yellow" if remote_addr != "127.0.0.1" else "cyan"
        log_history("Message Pinned", f"ID: {new_pin['id']} from [{ip_color}]{remote_addr}[/]")
        return self.pins, None

    def delete_pin(self, pin_id, remote_addr):
        original_count = len(self.pins)
        self.pins = [pin for pin in self.pins if pin.get('id') != pin_id]
        if len(self.pins) < original_count:
            ip_color = "yellow" if remote_addr != "127.0.0.1" else "cyan"
            log_history("Message Unpinned", f"ID: {pin_id} by [{ip_color}]{remote_addr}[/]")
            return self.pins, None
        else:
            return None, "Pin not found."