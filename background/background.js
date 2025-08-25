// Service worker pour l'extension
chrome.runtime.onInstalled.addListener(() => {
    console.log('Extension Surligne Wishlist installée');
});

// Gérer les messages entre popup et content script
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'getWishlist') {
        chrome.storage.sync.get(['wishlist'], (result) => {
            sendResponse({ wishlist: result.wishlist || '' });
        });
        return true; // Indique que la réponse sera asynchrone
    }
});
