document.addEventListener('DOMContentLoaded', () => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const currentTabId = tabs[0].id;
        loadRequests(currentTabId);
        chrome.tabs.get(currentTabId, tab => {
            activeTabHostname = new URL(tab.url).hostname;
        });
    });

    document.getElementById('downloadCsv').addEventListener('click', () => {
        downloadTableAsCSV('requestsTable');
    });

    document.getElementById('filterDropdown').addEventListener('change', () => {
        applyFilter();
    });

    document.getElementById('fileTypeDropdown').addEventListener('click', () => {
        document.getElementById('fileTypeFilters').classList.toggle('show');
    });

    document.querySelectorAll('#fileTypeFilters input').forEach(checkbox => {
        checkbox.addEventListener('change', () => {
            applyFilter();
        });
    });

    document.querySelectorAll('th[data-column]').forEach(header => {
        header.addEventListener('click', () => {
            const column = header.getAttribute('data-column');
            const order = header.classList.contains('sorted-asc') ? 'desc' : 'asc';
            sortTable(column, order);
            updateSortIndicators(header, order);
        });
    });
});

let requestsData = [];
let activeTabHostname = '';

function loadRequests(tabId) {
    chrome.runtime.sendMessage({ query: "fetchData", tabId: tabId }, response => {
        if (!response || !response.data) {
            console.error("Failed to load data from background script.");
            return;
        }

        console.log("Data loaded successfully:", response.data);
        requestsData = response.data;
        applyFilter();
    });
}

function applyFilter() {
    const filter = document.getElementById('filterDropdown').value;
    const selectedFileTypes = Array.from(document.querySelectorAll('#fileTypeFilters input:checked')).map(checkbox => checkbox.value);

    let filteredData = requestsData;

    if (filter === 'local') {
        filteredData = requestsData.filter(req => {
            return new URL(req.url).hostname === activeTabHostname;
        });
    } else if (filter === 'third-party') {
        filteredData = requestsData.filter(req => {
            return new URL(req.url).hostname !== activeTabHostname;
        });
    }

    filteredData = filteredData.filter(req => {
        return selectedFileTypes.includes(determineFileType(req.url, req.headers, req.type));
    });

    renderTable(filteredData);

    // Update the request count
    document.getElementById("requestCount").textContent = `Total Requests: ${filteredData.length}`;
}

function renderTable(data) {
    const requestList = document.getElementById("requestList");
    requestList.innerHTML = ''; // Clear existing rows
    data.forEach(req => {
        addRow(req);
    });

    // Add event listeners for tooltips
    document.querySelectorAll('.tooltip').forEach(tooltip => {
        tooltip.addEventListener('mouseenter', showTooltip);
        tooltip.addEventListener('mouseleave', hideTooltip);
    });
}

function sortTable(column, order) {
    requestsData.sort((a, b) => {
        if (column === 'size' || column === 'duration' || column === 'status') {
            return (order === 'asc' ? 1 : -1) * (parseFloat(a[column]) - parseFloat(b[column]));
        }
        if (a[column] < b[column]) return order === 'asc' ? -1 : 1;
        if (a[column] > b[column]) return order === 'asc' ? 1 : -1;
        return 0;
    });
    applyFilter();
}

function updateSortIndicators(header, order) {
    document.querySelectorAll('th[data-column]').forEach(th => {
        th.classList.remove('sorted-asc', 'sorted-desc');
    });
    header.classList.add(order === 'asc' ? 'sorted-asc' : 'sorted-desc');
}

function determineFileType(url, headers, type) {
    // Define known patterns for various file types
    const fileTypePatterns = {
        js: /\.(js|mjs)(\?.*)?$/,
        css: /\.css(\?.*)?$/,
        image: /\.(png|jpe?g|gif|webp|svg|ico|bmp|tiff?)(\?.*)?$/,
        font: /\.(woff2?|ttf|otf|eot)(\?.*)?$/,
        video: /\.(mp4|mov|avi|webm|mkv|flv)(\?.*)?$/,
        audio: /\.(mp3|wav|ogg|m4a|aac|flac)(\?.*)?$/,
        html: /\.(html?|xhtml)(\?.*)?$/,
        json: /\.json(\?.*)?$/
    };

    // Check the URL against the patterns
    for (const [fileType, pattern] of Object.entries(fileTypePatterns)) {
        if (pattern.test(url)) {
            console.log(`URL matched pattern: ${url} -> ${fileType}`);
            return fileType;
        }
    }

    // Check for Fetch/XHR requests
    if (type === 'xmlhttprequest' || type === 'fetch') {
        console.log(`Fetch/XHR request detected: ${url}`);
        return 'xhr';
    }

    // Check the headers if URL patterns do not match
    if (headers && headers['content-type']) {
        const contentType = headers['content-type'].toLowerCase();
        if (contentType.includes('javascript')) return 'js';
        if (contentType.includes('css')) return 'css';
        if (contentType.includes('html') || contentType.includes('xhtml')) return 'html';
        if (contentType.includes('image')) return 'image';
        if (contentType.includes('font') || contentType.includes('woff') || contentType.includes('ttf') || contentType.includes('otf')) return 'font';
        if (contentType.includes('video')) return 'video';
        if (contentType.includes('audio')) return 'audio';
        if (contentType.includes('json')) return 'json';
    }

    // Default to 'other' if no known patterns match
    console.log(`Defaulting to 'other' for URL: ${url}`);
    return 'other';
}

function downloadTableAsCSV(tableId, separator = ',') {
    const rows = document.querySelectorAll('table#' + tableId + ' tr');
    let csv = [];

    for (let row of rows) {
        let cols = row.querySelectorAll('td, th');
        let rowData = [];
        cols.forEach((col, index) => {
            if (index !== 6) { // Exclude the Action column (index 6)
                rowData.push(col.innerText);
            }
        });
        csv.push(rowData.join(separator));
    }

    let csvFile = new Blob([csv.join('\n')], { type: 'text/csv' });
    let downloadLink = document.createElement('a');
    downloadLink.download = 'requests.csv';
    downloadLink.href = window.URL.createObjectURL(csvFile);
    downloadLink.style.display = 'none';
    document.body.appendChild(downloadLink);
    downloadLink.click();
    document.body.removeChild(downloadLink);
}

function addRow(req) {
    const requestList = document.getElementById("requestList");
    const row = requestList.insertRow();
    const fileType = determineFileType(req.url, req.headers, req.type);

    row.className = `row-${fileType}`; // Add class based on file type

    row.insertCell(0).textContent = fileType;
    let cell = row.insertCell(1);
    cell.textContent = req.url;
    cell.className = 'url-cell';  // Use class for truncating URL
    row.insertCell(2).textContent = req.status;
    row.insertCell(3).textContent = req.size;
    
    // Add method cell with tooltip
    const methodCell = row.insertCell(4);
    methodCell.className = 'method-cell tooltip';
    methodCell.textContent = req.method;
    const tooltip = document.createElement('span');
    tooltip.className = 'tooltiptext';
    tooltip.textContent = formatHeaders(req.headers);
    methodCell.appendChild(tooltip);

    row.insertCell(5).textContent = req.duration;
    row.insertCell(6).innerHTML = `<a href="${req.url}" target="_blank" rel="noopener noreferrer">Open</a>`; // Link to open URL in a new tab
}

function formatHeaders(headers) {
    if (!headers) {
        return "No headers available";
    }
    return Object.entries(headers).map(([key, value]) => `${key}: ${value}`).join('\n');
}

function showTooltip(event) {
    const tooltip = event.target.querySelector('.tooltiptext');
    if (tooltip) {
        tooltip.style.visibility = 'visible';
        tooltip.style.opacity = '1';
    }
}

function hideTooltip(event) {
    const tooltip = event.target.querySelector('.tooltiptext');
    if (tooltip) {
        tooltip.style.visibility = 'hidden';
        tooltip.style.opacity = '0';
    }
}

