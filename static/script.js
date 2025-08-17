document.addEventListener('DOMContentLoaded', () => {
    const PIN_LIMIT = 5;

    // --- Image Preview Logic ---
    const imagePreviewPopup = document.getElementById('imagePreviewPopup');
    const fileLinks = document.querySelectorAll('.file-link-preview');
    const supportedImageExtensions = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.bmp'];
    let previewFetchTimeout;

    if (imagePreviewPopup) {
        const positionPreviewPopup = (mouseEvent) => {
            const img = imagePreviewPopup.querySelector('img');
            if (!img || !img.complete) {
                requestAnimationFrame(() => positionPreviewPopup(mouseEvent));
                return;
            }
            const popupWidth = imagePreviewPopup.offsetWidth;
            const popupHeight = imagePreviewPopup.offsetHeight;
            const viewportWidth = window.innerWidth;
            const viewportHeight = window.innerHeight;
            const cursorPadding = 15;
            let top = mouseEvent.clientY + cursorPadding;
            let left = mouseEvent.clientX + cursorPadding;
            if (left + popupWidth > viewportWidth) { left = mouseEvent.clientX - popupWidth - cursorPadding; }
            if (top + popupHeight > viewportHeight) { top = mouseEvent.clientY - popupHeight - cursorPadding; }
            imagePreviewPopup.style.top = `${top}px`;
            imagePreviewPopup.style.left = `${left}px`;
        };
        
        fileLinks.forEach(link => {
            link.addEventListener('mouseenter', (e) => {
                const encodedFilename = link.dataset.filename;
                const filename = decodeURIComponent(encodedFilename);
                const extension = filename.substring(filename.lastIndexOf('.')).toLowerCase();
                if (!supportedImageExtensions.includes(extension)) { return; }
                clearTimeout(previewFetchTimeout);
                previewFetchTimeout = setTimeout(async () => {
                    try {
                        const response = await fetch(`/api/preview/${encodedFilename}`);
                        if (!response.ok) return;
                        const result = await response.json();
                        if (result.success && result.data) {
                            imagePreviewPopup.innerHTML = `<img src="${result.data}" alt="Preview">`;
                            positionPreviewPopup(e);
                            imagePreviewPopup.classList.add('visible');
                        }
                    } catch (error) { console.error('Error fetching image preview:', error); }
                }, 100);
            });
            link.addEventListener('mouseleave', () => {
                clearTimeout(previewFetchTimeout);
                imagePreviewPopup.classList.remove('visible');
                setTimeout(() => { if (!imagePreviewPopup.classList.contains('visible')) { imagePreviewPopup.innerHTML = ''; } }, 200);
            });
            link.addEventListener('mousemove', (e) => {
                if (imagePreviewPopup.classList.contains('visible')) { positionPreviewPopup(e); }
            });
        });
    }

    // --- Connect Device Modal Logic ---
    const connectModal = document.getElementById('connectModal');
    const openConnectBtn = document.getElementById('connectBtn');
    const closeConnectBtn = document.getElementById('closeConnectModal');
    const connectViewToggle = document.getElementById('connectViewToggle');
    const ipConnectView = document.getElementById('ipConnectView');
    const wifiConnectView = document.getElementById('wifiConnectView');
    const ipQrContainer = document.getElementById('ipQrContainer');
    const wifiQrForm = document.getElementById('wifiQrForm');
    const generateWifiQrBtn = document.getElementById('generateWifiQrBtn');
    const wifiQrContainer = document.getElementById('wifiQrContainer');

    const fetchQrCode = async (type, payload = {}) => {
        try {
            const response = await fetch('/api/qr_code', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ type, ...payload })
            });
            if (!response.ok) throw new Error('Server returned an error.');
            const result = await response.json();
            if (result.success) {
                return result.image;
            } else {
                throw new Error(result.error || 'Failed to generate QR code.');
            }
        } catch (error) {
            console.error(`Error fetching ${type} QR code:`, error);
            return '<p style="color:var(--c-error-text); font-size:0.8rem;">Could not load QR code.</p>';
        }
    };

    if (connectModal && openConnectBtn && closeConnectBtn) {
        openConnectBtn.addEventListener('click', async () => {
            connectModal.classList.add('visible');
            const qrImageSrc = await fetchQrCode('ip');
            ipQrContainer.innerHTML = qrImageSrc.startsWith('data:image') 
                ? `<img src="${qrImageSrc}" alt="Server IP QR Code">` 
                : qrImageSrc;
        });

        const closeModal = () => connectModal.classList.remove('visible');
        closeConnectBtn.addEventListener('click', closeModal);
        connectModal.addEventListener('click', (e) => {
            if (e.target === connectModal) { closeModal(); }
        });

        connectViewToggle.addEventListener('change', () => {
            const isWifiView = connectViewToggle.checked;
            ipConnectView.classList.toggle('view-hidden', isWifiView);
            wifiConnectView.classList.toggle('view-hidden', !isWifiView);
        });

        wifiQrForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const ssid = document.getElementById('wifiSSID').value;
            const password = document.getElementById('wifiPassword').value;

            generateWifiQrBtn.disabled = true;
            generateWifiQrBtn.textContent = 'Generating...';
            wifiQrContainer.innerHTML = '<div class="spinner"></div>';
            
            const qrImageSrc = await fetchQrCode('wifi', { ssid, password });
            wifiQrContainer.innerHTML = qrImageSrc.startsWith('data:image')
                ? `<img src="${qrImageSrc}" alt="Wi-Fi QR Code">`
                : qrImageSrc;

            generateWifiQrBtn.disabled = false;
            generateWifiQrBtn.textContent = 'Generate QR Code';
        });
    }

    // --- WebSocket Connection ---
    const socket = io();
    socket.on('text_updated', function(data) {
        if (sharedTextArea) {
            sharedTextArea.value = data.text;
            updateTextMeta();
            setStatus('[OK] Buffer synced from another client.', 'info');
        }
    });
    socket.on('pins_updated', function(data) {
        renderPinnedMessages(data.pins);
        updatePinButtonState(data.pins.length);
    });

    // --- Theme Toggle Logic ---
    const themeToggle = document.getElementById('theme-toggle');
    if (themeToggle) {
        themeToggle.addEventListener('click', () => {
            const isDark = document.documentElement.classList.toggle('dark');
            localStorage.setItem('theme', isDark ? 'dark' : 'light');
        });
    }

    // --- File Upload Logic ---
    function fileUploaded() {
        const fileInput = document.getElementById('fileInput');
        const uploadButton = document.getElementById('uploadButton');
        const chooseButton = document.getElementById('chooseButton');
        const fileDropZone = document.getElementById('fileDropZone');

        if (fileInput.files.length > 0) {
            fileDropZone.classList.add('file-selected');
            let displayNames = [];
            for (let i = 0; i < fileInput.files.length; i++) {
                const filename = fileInput.files[i].name;
                displayNames.push(filename.length > 25 ? filename.substring(0, 22) + '...' : filename);
            }
            fileDropZone.innerHTML = `<p><strong>Selected:</strong> ${displayNames.join(', ')}</p>`;
            chooseButton.textContent = 'Choose Another';
            uploadButton.textContent = `Upload ${fileInput.files.length > 1 ? fileInput.files.length + ' Files' : 'Now'}`;
            uploadButton.disabled = false;
        } else {
            fileDropZone.classList.remove('file-selected');
            fileDropZone.innerHTML = '<p><strong>Drag & drop files here</strong> or click to select</p>';
            chooseButton.textContent = 'Choose File';
            uploadButton.textContent = 'Upload';
            uploadButton.disabled = true;
        }
    }

    const fileDropZone = document.getElementById('fileDropZone');
    if (fileDropZone) {
        fileDropZone.addEventListener('dragover', (e) => { e.preventDefault(); fileDropZone.classList.add('drag-over'); });
        fileDropZone.addEventListener('dragleave', () => { fileDropZone.classList.remove('drag-over'); });
        fileDropZone.addEventListener('drop', (e) => {
            e.preventDefault();
            fileDropZone.classList.remove('drag-over');
            document.getElementById('fileInput').files = e.dataTransfer.files;
            fileUploaded();
        });
        fileDropZone.addEventListener('click', () => { document.getElementById('fileInput').click(); });
    }

    // --- Full Page File Drop Logic ---
    const fullPageDropZone = document.getElementById('fullPageDropZone');
    const fileInputForDrop = document.getElementById('fileInput');
    if (fullPageDropZone && fileInputForDrop) {
        let dragCounter = 0;
        window.addEventListener('dragenter', (e) => { e.preventDefault(); dragCounter++; fullPageDropZone.classList.add('active'); });
        window.addEventListener('dragover', (e) => { e.preventDefault(); });
        window.addEventListener('dragleave', (e) => { e.preventDefault(); dragCounter--; if (dragCounter === 0) { fullPageDropZone.classList.remove('active'); } });
        window.addEventListener('drop', (e) => {
            e.preventDefault();
            dragCounter = 0;
            fullPageDropZone.classList.remove('active');
            if (e.target.id !== 'fileDropZone' && !fileDropZone.contains(e.target)) {
                fileInputForDrop.files = e.dataTransfer.files;
                fileUploaded();
            }
        });
    }

    // --- AJAX File Upload Logic (NEWLY ADDED) ---
    const uploadForm = document.getElementById('uploadForm');
    const fileInput = document.getElementById('fileInput');
    const uploadButton = document.getElementById('uploadButton');
    const progressContainer = document.getElementById('uploadProgressContainer');
    const progressBar = document.getElementById('uploadProgressBar');

    if (fileInput) {
    fileInput.addEventListener('change', fileUploaded);
    }

    if (uploadForm) {
        uploadForm.addEventListener('submit', (e) => {
            e.preventDefault(); // Prevent the default form submission (page reload)

            if (!fileInput.files.length) return;

            const formData = new FormData();
            for (const file of fileInput.files) {
                formData.append('file', file);
            }

            // UI Updates on Upload Start
            uploadButton.disabled = true;
            uploadButton.textContent = 'Uploading...';
            if (progressContainer) progressContainer.style.display = 'block';
            if (progressBar) progressBar.style.width = '0%';

            // Create and configure the AJAX request
            const xhr = new XMLHttpRequest();
            xhr.open('POST', uploadForm.action, true);
            
            // This is the key part for the progress bar
            xhr.upload.addEventListener('progress', (event) => {
                if (event.lengthComputable) {
                    const percentComplete = (event.loaded / event.total) * 100;
                    if (progressBar) progressBar.style.width = percentComplete + '%';
                }
            });

            // Handle completion of the upload
            xhr.onload = () => {
                if (xhr.status >= 200 && xhr.status < 400) {
                    // On success, reload the page to see the new file list and flash messages
                    window.location.reload();
                } else {
                    // On error, show a status message and reset the UI
                    setStatus(`[ERR] Upload failed. Server responded with status ${xhr.status}.`, 'error');
                    console.error('Upload failed:', xhr.responseText);
                    if (progressContainer) progressContainer.style.display = 'none';
                    uploadButton.disabled = false;
                    fileUploaded(); // Resets the button text based on file selection
                }
            };

            // Handle network errors
            xhr.onerror = () => {
                setStatus('[ERR] A network error occurred during the upload.', 'error');
                if (progressContainer) progressContainer.style.display = 'none';
                uploadButton.disabled = false;
                fileUploaded();
            };

            // Send the form data
            xhr.send(formData);
        });
    }


    // --- Content Management Logic ---
    const sharedTextArea = document.getElementById('sharedTextArea');
    const commitBtn = document.getElementById('commitBtn');
    const selectBtn = document.getElementById('selectBtn');
    const clearBtn = document.getElementById('clearBtn');
    const pinBtn = document.getElementById('pinBtn');
    const clipboardStatus = document.getElementById('clipboardStatus');
    const textMeta = document.getElementById('textMeta');
    const selectTextAction = document.getElementById('selectTextAction');
    const viewToggleSwitch = document.getElementById('viewToggleSwitch');
    const sharedTextView = document.getElementById('shared-text-view');
    const pinnedMessagesView = document.getElementById('pinned-messages-view');
    const pinnedMessagesContainer = document.getElementById('pinned-messages-container');
    const bufferTitle = document.getElementById('buffer-title');
    const isLocal = ['localhost', '127.0.0.1', ''].includes(window.location.hostname.toLowerCase());

    if (selectTextAction) { selectTextAction.textContent = isLocal ? 'copies to clipboard' : 'highlights for copying'; }
    function updateTextMeta() { if (sharedTextArea && textMeta) { const charCount = sharedTextArea.value.length; textMeta.textContent = `${charCount} chars`; updatePinButtonState(); } }
    if (sharedTextArea) { sharedTextArea.addEventListener('input', updateTextMeta); }
    function setStatus(message, type = 'info', duration = 4000) { if (clipboardStatus) { clipboardStatus.textContent = message; clipboardStatus.className = 'clipboard-status'; clipboardStatus.classList.add(`status-${type}`); setTimeout(() => { if (clipboardStatus.textContent === message) { clipboardStatus.textContent = ''; clipboardStatus.className = 'clipboard-status'; } }, duration); } }
    async function loadSharedText() { if (!sharedTextArea) return; try { const response = await fetch('/api/shared-text'); if (!response.ok) throw new Error(`Server error: ${response.status}`); const result = await response.json(); if (result.success) { sharedTextArea.value = result.text; updateTextMeta(); } else { throw new Error(result.error || 'Unknown server error'); } } catch (error) { console.error('Error loading shared text:', error); setStatus(`[ERR] Load failed: ${error.message}`, 'error'); sharedTextArea.value = 'Error loading content.'; sharedTextArea.disabled = true; if (commitBtn) commitBtn.disabled = true; } }
    async function commitSharedText() { if (!sharedTextArea || !commitBtn) return; const textToSend = sharedTextArea.value; commitBtn.disabled = true; commitBtn.textContent = 'Committing...'; setStatus('', 'info'); try { const response = await fetch('/api/shared-text', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: textToSend }), }); if (!response.ok) throw new Error(`Server error: ${response.status}`); const result = await response.json(); if (result.success) { setStatus('[OK] Buffer updated.', 'success'); } else { throw new Error(result.error || 'Unknown server error'); } } catch (error) { console.error('Error committing shared text:', error); setStatus(`[ERR] Commit failed: ${error.message}`, 'error'); } finally { commitBtn.disabled = false; commitBtn.textContent = 'Commit'; } }
    function clearSharedText() { if (sharedTextArea) { sharedTextArea.value = ''; updateTextMeta(); commitSharedText(); setStatus('[OK] Buffer cleared.', 'success'); } }
    async function selectSharedText() { if (!sharedTextArea || !selectBtn) return; setStatus('', 'info'); const textToCopy = sharedTextArea.value; if (!textToCopy) { setStatus('[INFO] Buffer is empty, nothing to select.', 'info'); return; } if (isLocal) { selectBtn.disabled = true; selectBtn.textContent = 'Selecting...'; try { const response = await fetch('/api/copy-text', { method: 'POST' }); if (!response.ok) throw new Error(`Server error: ${response.status}`); const result = await response.json(); if (result.success) { setStatus('[OK] Text selected to server clipboard.', 'success'); } else { throw new Error(result.error || 'Unknown server error'); } } catch (error) { console.error('Error selecting text:', error); setStatus(`[ERR] Failed to select: ${error.message}`, 'error'); } finally { selectBtn.disabled = false; selectBtn.textContent = 'Select'; } } else { try { await navigator.clipboard.writeText(textToCopy); setStatus('[OK] Text copied to clipboard.', 'success'); } catch (err) { selectText(sharedTextArea); setStatus('[OK] Text selected. Use Ctrl+C / Cmd+C.', 'info'); } } }

    // --- Pinned Messages Functions ---
    function updatePinButtonState(pinCount) { if (!pinBtn) return; const currentPinCount = pinCount ?? (pinnedMessagesContainer.children.length - (pinnedMessagesContainer.querySelector('.no-pins-message') ? 1 : 0)); const isTextAreaEmpty = sharedTextArea.value.trim() === ''; if (currentPinCount >= PIN_LIMIT) { pinBtn.disabled = true; pinBtn.title = `Pin limit of ${PIN_LIMIT} reached.`; } else if (isTextAreaEmpty) { pinBtn.disabled = true; pinBtn.title = 'Cannot pin empty text.'; } else { pinBtn.disabled = false; pinBtn.title = 'Pin the current text'; } }
    async function handlePinClick() { const textToPin = sharedTextArea.value; if (textToPin.trim() === '' || pinBtn.disabled) return; pinBtn.disabled = true; try { const response = await fetch('/api/pins', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: textToPin }), }); const result = await response.json(); if (!result.success) { throw new Error(result.error || 'Failed to pin message.'); } setStatus('[OK] Message pinned.', 'success'); if (viewToggleSwitch) { viewToggleSwitch.checked = true; toggleViews(); } } catch (error) { console.error('Error pinning message:', error); setStatus(`[ERR] ${error.message}`, 'error'); } }
    async function handleUnpinClick(pinId) { try { const response = await fetch(`/api/pins/${pinId}`, { method: 'DELETE' }); const result = await response.json(); if (!result.success) { throw new Error(result.error || 'Failed to unpin message.'); } setStatus('[OK] Message unpinned.', 'success'); } catch (error) { console.error('Error unpinning message:', error); setStatus(`[ERR] ${error.message}`, 'error'); } }
    function renderPinnedMessages(pins = []) { if (!pinnedMessagesContainer) return; pinnedMessagesContainer.innerHTML = ''; if (pins.length === 0) { pinnedMessagesContainer.innerHTML = '<p class="no-pins-message">No pinned messages. Type something in the shared buffer and click "Pin" to save it here.</p>'; return; } pins.forEach(pin => { const card = document.createElement('div'); card.className = 'pin-card'; card.dataset.id = pin.id; card.innerHTML = `<div class="pin-card-content">${escapeHTML(pin.text)}</div><div class="pin-card-actions"><button class="btn btn-secondary copy-pin-btn" title="Copy to Clipboard">Copy</button><button class="btn btn-secondary select-pin-btn" title="Select Text">Select</button><button class="btn btn-icon unpin-btn" title="Unpin Message"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg></button></div>`; pinnedMessagesContainer.appendChild(card); }); }
    function escapeHTML(str) { return str.replace(/[&<>"']/g, match => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[match]); }
    function toggleViews() { const isPinnedView = viewToggleSwitch.checked; sharedTextView.classList.toggle('view-hidden', isPinnedView); pinnedMessagesView.classList.toggle('view-hidden', !isPinnedView); if (bufferTitle) { bufferTitle.textContent = isPinnedView ? 'Pinned Buffer' : 'Shared Text Buffer'; } }
    if (viewToggleSwitch) { viewToggleSwitch.addEventListener('change', toggleViews); }
    if (pinnedMessagesContainer) { pinnedMessagesContainer.addEventListener('click', async (e) => { const copyBtn = e.target.closest('.copy-pin-btn'); const selectBtn = e.target.closest('.select-pin-btn'); const unpinBtn = e.target.closest('.unpin-btn'); if (copyBtn) { const card = copyBtn.closest('.pin-card'); const content = card.querySelector('.pin-card-content').textContent; try { await navigator.clipboard.writeText(content); setStatus('[OK] Pinned text copied.', 'success'); } catch (err) { setStatus('[ERR] Failed to copy.', 'error'); } } if (selectBtn) { const card = selectBtn.closest('.pin-card'); const contentElement = card.querySelector('.pin-card-content'); selectText(contentElement); setStatus('[OK] Text selected. Use Ctrl+C / Cmd+C.', 'info'); } if (unpinBtn) { const card = unpinBtn.closest('.pin-card'); const pinId = card.dataset.id; if (pinId) { handleUnpinClick(pinId); } } }); }

    // --- General Purpose & Utility Functions ---
    function selectText(element) { if (!element) return; const range = document.createRange(); range.selectNodeContents(element); const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range); }
    function dismissMessage(messageElement) { if (messageElement) { messageElement.style.opacity = '0'; messageElement.style.transform = 'translateY(-10px)'; setTimeout(() => messageElement.remove(), 300); } }
    function handleFlashMessages() { document.querySelectorAll('.flash-messages .close-flash').forEach(button => { button.addEventListener('click', (event) => { dismissMessage(event.target.parentElement); }); }); document.querySelectorAll('.flash-messages li').forEach(message => { setTimeout(() => dismissMessage(message), 5000); }); }

    const downloadSelectedBtn = document.getElementById('downloadSelectedBtn');
    const selectAllFilesCheckbox = document.getElementById('selectAllFilesCheckbox');
    const fileCheckboxes = document.querySelectorAll('.file-checkbox');

    function updateDownloadSelectedButtonState() {
        if (!downloadSelectedBtn || !fileCheckboxes) return;
        const anySelected = Array.from(fileCheckboxes).some(cb => cb.checked);
        downloadSelectedBtn.disabled = !anySelected;
        if (selectAllFilesCheckbox) {
            const visibleCheckboxes = Array.from(fileCheckboxes).filter(cb => {
                const parentRow = cb.closest('tr');
                return parentRow && !parentRow.classList.contains('row-hidden');
            });
            if (visibleCheckboxes.length === 0) {
                selectAllFilesCheckbox.checked = false;
            } else {
                const allVisibleSelected = visibleCheckboxes.every(cb => cb.checked);
                selectAllFilesCheckbox.checked = allVisibleSelected;
            }
        }
    }
    
    if (selectAllFilesCheckbox) {
        selectAllFilesCheckbox.addEventListener('change', () => {
            const isChecked = selectAllFilesCheckbox.checked;
            fileCheckboxes.forEach(cb => {
                const parentRow = cb.closest('tr');
                if (parentRow && !parentRow.classList.contains('row-hidden')) {
                    cb.checked = isChecked;
                }
            });
            updateDownloadSelectedButtonState();
        });
    }

    fileCheckboxes.forEach(cb => {
        cb.addEventListener('change', updateDownloadSelectedButtonState);
    });

    // --- Search Functionality for Download List ---
    const searchToggleBtn = document.getElementById('searchToggleBtn');
    const searchContainer = document.getElementById('searchContainer');
    const searchInput = document.getElementById('searchInput');
    const clearSearchBtn = document.getElementById('clearSearchBtn');
    const fileTableRows = document.querySelectorAll('#downloadSelectedForm tbody tr:not(#noResultsRow)');
    const noResultsRow = document.getElementById('noResultsRow');

    if (searchToggleBtn && searchContainer && searchInput && fileTableRows.length > 0) {
        searchToggleBtn.addEventListener('click', () => {
            searchContainer.classList.toggle('visible');
            if (searchContainer.classList.contains('visible')) {
                searchInput.focus();
            } else {
                searchInput.blur();
            }
        });

        searchInput.addEventListener('input', () => {
            const query = searchInput.value.toLowerCase().trim();
            let visibleCount = 0;

            if (query.length > 0) {
                clearSearchBtn.classList.add('visible');
            } else {
                clearSearchBtn.classList.remove('visible');
            }

            fileTableRows.forEach(row => {
                const fileNameLink = row.querySelector('td:nth-child(2) a');
                if (fileNameLink) {
                    const fileName = fileNameLink.textContent.toLowerCase();
                    if (fileName.includes(query)) {
                        row.classList.remove('row-hidden');
                        visibleCount++;
                    } else {
                        row.classList.add('row-hidden');
                    }
                }
            });

            if (noResultsRow) {
                noResultsRow.style.display = visibleCount === 0 ? '' : 'none';
            }
            updateDownloadSelectedButtonState();
        });

        clearSearchBtn.addEventListener('click', () => {
            searchInput.value = '';
            const event = new Event('input', { bubbles: true, cancelable: true });
            searchInput.dispatchEvent(event);
            searchInput.focus();
        });
    }

    // --- Dynamic Scroll Buttons Logic ---
    const scrollPageBtn = document.getElementById('scrollPageBtn');
    const scrollBufferBtn = document.getElementById('scrollBufferBtn');
    if (scrollPageBtn) { const updatePageScrollBtn = () => { const scrollableHeight = document.documentElement.scrollHeight - window.innerHeight; if (scrollableHeight > 50) { scrollPageBtn.classList.add('visible'); } else { scrollPageBtn.classList.remove('visible'); } if (window.scrollY > scrollableHeight - 50) { scrollPageBtn.classList.add('scroll-to-top'); scrollPageBtn.title = 'Scroll to Top'; } else { scrollPageBtn.classList.remove('scroll-to-top'); scrollPageBtn.title = 'Scroll to Bottom'; } }; scrollPageBtn.addEventListener('click', () => { if (scrollPageBtn.classList.contains('scroll-to-top')) { window.scrollTo({ top: 0, behavior: 'smooth' }); } else { window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }); } }); window.addEventListener('scroll', updatePageScrollBtn, { passive: true }); updatePageScrollBtn(); }
    if (scrollBufferBtn && sharedTextArea) { const updateBufferScrollBtn = () => { const scrollableHeight = sharedTextArea.scrollHeight - sharedTextArea.clientHeight; if (scrollableHeight > 10) { scrollBufferBtn.classList.add('visible'); } else { scrollBufferBtn.classList.remove('visible'); } if (sharedTextArea.scrollTop > scrollableHeight - 10) { scrollBufferBtn.classList.add('scroll-to-top'); scrollBufferBtn.title = 'Scroll to Top'; } else { scrollBufferBtn.classList.remove('scroll-to-top'); scrollBufferBtn.title = 'Scroll to End'; } }; scrollBufferBtn.addEventListener('click', () => { if (scrollBufferBtn.classList.contains('scroll-to-top')) { sharedTextArea.scrollTo({ top: 0, behavior: 'smooth' }); } else { sharedTextArea.scrollTo({ top: sharedTextArea.scrollHeight, behavior: 'smooth' }); } }); sharedTextArea.addEventListener('scroll', updateBufferScrollBtn, { passive: true }); sharedTextArea.addEventListener('input', updateBufferScrollBtn); updateBufferScrollBtn(); }

    // --- Initial Page Load Setup ---
    loadSharedText().then(() => { if (scrollBufferBtn) { setTimeout(() => { const updateBufferScrollBtn = scrollBufferBtn.handler; if(updateBufferScrollBtn) updateBufferScrollBtn(); }, 100); } });
    updateTextMeta();
    fileUploaded();
    handleFlashMessages();
    toggleViews();
    if (document.getElementById('downloadSelectedForm')) { updateDownloadSelectedButtonState(); }
    if (commitBtn) commitBtn.addEventListener('click', commitSharedText);
    if (selectBtn) selectBtn.addEventListener('click', selectSharedText);
    if (clearBtn) clearBtn.addEventListener('click', clearSharedText);
    if (pinBtn) pinBtn.addEventListener('click', handlePinClick);
});