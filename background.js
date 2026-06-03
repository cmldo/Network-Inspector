let activeTabId = -1;
let activeTabHostname = '';
let requests = {};

chrome.tabs.onActivated.addListener(activeInfo => {
    activeTabId = activeInfo.tabId;
    chrome.tabs.get(activeTabId, tab => {
        if (isValidURL(tab.url)) {
            activeTabHostname = new URL(tab.url).hostname;
            loadRequestsForActiveTab();
            addInitialRequest(tab.url); // Add the tab URL as an initial request
            console.log(`Activated tab: ${activeTabId}, URL: ${tab.url}`);
        } else {
            console.warn(`Invalid URL: ${tab.url}`);
        }
    });
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (tabId === activeTabId && changeInfo.status === 'loading') {
        // Page is being refreshed or a new page is loading in the same tab
        clearRequestsForActiveTab();
    }
    if (tabId === activeTabId && changeInfo.url) {
        if (isValidURL(changeInfo.url)) {
            activeTabHostname = new URL(changeInfo.url).hostname;
            clearRequestsForActiveTab(); // Clear requests when navigating within the same tab
            addInitialRequest(changeInfo.url); // Add the new URL as an initial request
            loadRequestsForActiveTab();
            console.log(`Updated tab: ${activeTabId}, URL: ${changeInfo.url}`);
        } else {
            console.warn(`Invalid URL: ${changeInfo.url}`);
        }
    }
});

chrome.webRequest.onBeforeRequest.addListener(
    details => {
        if (details.tabId === activeTabId) {
            console.log(`Request URL: ${details.url}`);
            if (!requests[details.tabId]) {
                requests[details.tabId] = {};
            }
            requests[details.tabId][details.requestId] = {
                url: details.url,
                method: details.method,
                startTime: details.timeStamp,
                type: details.type, // Save the request type
                headers: {} // Initialize headers
            };
        }
    },
    { urls: ["<all_urls>"] },
    ["extraHeaders"]
);

chrome.webRequest.onCompleted.addListener(
    details => {
        if (details.tabId === activeTabId && requests[details.tabId] && requests[details.tabId][details.requestId]) {
            const requestDetails = requests[details.tabId][details.requestId];
            requestDetails.status = details.statusCode;
            requestDetails.size = details.responseHeaders?.find(header => header.name.toLowerCase() === 'content-length')?.value || 'unknown';
            requestDetails.endTime = details.timeStamp;
            requestDetails.duration = (requestDetails.endTime - requestDetails.startTime).toFixed(2); // Duration in milliseconds
            requestDetails.headers = details.responseHeaders.reduce((acc, header) => {
                acc[header.name.toLowerCase()] = header.value;
                return acc;
            }, {});
            requests[details.tabId][details.requestId] = requestDetails;

            // Save the updated requests object to storage
            chrome.storage.local.set({ requests }, () => {
                if (chrome.runtime.lastError) {
                    console.error("Failed to save requests:", chrome.runtime.lastError.message, chrome.runtime.lastError);
                } else {
                    console.log("Requests saved successfully.");
                }
            });
        }
    },
    { urls: ["<all_urls>"] },
    ["responseHeaders", "extraHeaders"]
);

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.query === "fetchData" && msg.tabId !== undefined) {
        // Load requests for the specified tabId from storage
        chrome.storage.local.get("requests", (data) => {
            if (chrome.runtime.lastError) {
                console.error("Failed to load requests:", chrome.runtime.lastError.message, chrome.runtime.lastError);
                sendResponse({ data: [] });
            } else {
                const tabRequests = data.requests ? data.requests[msg.tabId] || {} : {};
                sendResponse({ data: Object.values(tabRequests) });
            }
        });
        return true; // Indicate that we will send a response asynchronously
    }
});

function loadRequestsForActiveTab() {
    chrome.storage.local.get("requests", (data) => {
        if (chrome.runtime.lastError) {
            console.error("Failed to load requests:", chrome.runtime.lastError.message, chrome.runtime.lastError);
        } else {
            requests = data.requests || {};
            console.log("Requests loaded successfully.");
        }
    });
}

function clearRequestsForActiveTab() {
    if (requests[activeTabId]) {
        delete requests[activeTabId];
        chrome.storage.local.set({ requests }, () => {
            if (chrome.runtime.lastError) {
                console.error("Failed to clear requests:", chrome.runtime.lastError.message, chrome.runtime.lastError);
            } else {
                console.log("Requests cleared successfully.");
            }
        });
    }
}

function addInitialRequest(url) {
    if (!requests[activeTabId]) {
        requests[activeTabId] = {};
    }
    const requestId = 'initial';
    requests[activeTabId][requestId] = {
        url: url,
        method: 'GET',
        startTime: Date.now(),
        headers: {},
        status: 'N/A',
        size: 'N/A',
        endTime: 'N/A',
        duration: 'N/A'
    };
    chrome.storage.local.set({ requests }, () => {
        if (chrome.runtime.lastError) {
            console.error("Failed to save initial request:", chrome.runtime.lastError.message, chrome.runtime.lastError);
        } else {
            console.log("Initial request saved successfully.");
        }
    });
}

function isValidURL(string) {
    try {
        new URL(string);
        return true;
    } catch (e) {
        return false;
    }
}


