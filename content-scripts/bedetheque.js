class WishlistHighlighter {
    constructor() {
        this.wishlist = '';
        this.parsedWishlist = [];
        this.debug = true; // Activer les logs pour voir le matching exact
        this.init();
    }

    async init() {
        this.log('🚀 Initialisation du WishlistHighlighter...');

        await this.loadWishlist();
        this.parseWishlist();
        this.highlightWishlistItems();

        // Écouter les mises à jour de la wishlist
        chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
            if (message.action === 'wishlistUpdated') {
                this.log('📝 Wishlist mise à jour, re-analyse en cours...');
                this.loadWishlist().then(() => {
                    this.parseWishlist();
                    this.highlightWishlistItems();
                });
            }
        });

        this.log('✅ WishlistHighlighter initialisé avec succès');
    }

    log(message, ...args) {
        if (this.debug) {
            console.log(`[SurligneWishlist] ${message}`, ...args);
        }
    }

    async loadWishlist() {
        return new Promise((resolve) => {
            chrome.storage.local.get(null, (result) => {
                this.log(`📚 Tentative de chargement de la wishlist depuis le stockage local...`);

                // Vérifier d'abord s'il y a un index global
                if (result.wishlist_index) {
                    try {
                        const index = JSON.parse(result.wishlist_index);
                        this.log(`📋 Index trouvé: ${index.count} items, ${(index.totalSize / 1024).toFixed(2)} KB`);

                        // Charger tous les items individuels
                        const items = [];
                        Object.keys(result).forEach(key => {
                            if (key.startsWith('wishlist_item_') && key !== 'wishlist_index') {
                                try {
                                    const item = JSON.parse(result[key]);
                                    items.push(item);
                                } catch (error) {
                                    this.log(`❌ Erreur parsing item ${key}:`, error);
                                }
                            }
                        });

                        this.wishlist = JSON.stringify(items);
                        this.log(`📚 ${items.length} items chargés depuis le stockage local`);

                    } catch (error) {
                        this.log(`❌ Erreur lors du chargement de l'index:`, error);
                        this.wishlist = '';
                    }
                } else {
                    this.log(`⚠️ Aucune wishlist trouvée dans le stockage local`);
                    this.wishlist = '';
                }

                this.log(`📚 Wishlist finale: ${this.wishlist ? this.wishlist.length : 0} caractères`);
                resolve();
            });
        });
    }

    parseWishlist() {
        if (!this.wishlist) {
            this.log('⚠️ Aucune wishlist trouvée');
            this.parsedWishlist = [];
            return;
        }

        try {
            this.log(`🔍 Début du parsing de la wishlist...`);
            this.log(`🔍 Type de wishlist: ${typeof this.wishlist}`);
            this.log(`🔍 Longueur: ${this.wishlist.length} caractères`);

            // Parser le format JSON de la wishlist
            let wishlistData;
            if (typeof this.wishlist === 'string') {
                wishlistData = JSON.parse(this.wishlist);
            } else if (typeof this.wishlist === 'object') {
                wishlistData = this.wishlist;
            } else {
                throw new Error(`Type de wishlist invalide: ${typeof this.wishlist}`);
            }

            this.log(`🔍 Données parsées:`, wishlistData);

            // Vérifier que c'est bien un array d'objets
            if (Array.isArray(wishlistData) && wishlistData.length > 0) {
                if (typeof wishlistData[0] === 'object') {
                    // Format attendu : array d'objets
                    this.parsedWishlist = wishlistData;
                } else {
                    // Format invalide : vider la wishlist
                    this.log('❌ Format de wishlist invalide détecté, vidage...');
                    this.parsedWishlist = [];
                    this.wishlist = '';
                }
            } else {
                this.parsedWishlist = [];
            }

            this.log(`🔍 Wishlist parsée: ${this.parsedWishlist.length} items`);
            if (this.debug && this.parsedWishlist.length > 0) {
                this.log('📋 Exemples d\'items:', this.parsedWishlist.slice(0, 3));
            }
        } catch (error) {
            this.log('❌ Erreur lors du parsing de la wishlist:', error);
            this.log('❌ Contenu de la wishlist qui pose problème:', this.wishlist);
            this.parsedWishlist = [];
            this.wishlist = '';
        }
    }

    parseBedethequeItem(titleCell) {
        // Utiliser innerText directement (plus fiable que textContent)
        const fullText = titleCell.innerText.trim();

        // Nettoyer et normaliser le texte
        const normalizedText = this.normalizeTitle(fullText);

        // Log du parsing pour debug
        if (this.debug) {
            this.log(`🔍 Parsing item: "${fullText}"`);
            this.log(`  - Texte normalisé: "${normalizedText}"`);
        }

        return {
            fullText: fullText,
            normalizedText: normalizedText
        };
    }

    normalizeTitle(title) {
        // Nettoyer et normaliser le titre pour la comparaison
        return title
            .toLowerCase()
            .replace(/\s+/g, ' ') // Normaliser espaces et retours à la ligne
            .replace(/[^\w\s-]/g, '') // Supprimer caractères spéciaux
            .trim();
    }

    highlightWishlistItems() {
        this.log('🔍 Recherche des BD sur la page...');

        const bdRows = document.querySelectorAll('table tr');
        this.log(`📊 ${bdRows.length} lignes trouvées dans le tableau`);

        let highlightedCount = 0;
        let processedCount = 0;

        bdRows.forEach((row, index) => {
            const titleCell = row.querySelector('td:first-child a');
            if (titleCell) {
                processedCount++;

                // Parser la structure spécifique de Bedetheque
                const parsedItem = this.parseBedethequeItem(titleCell);

                if (this.debug && processedCount <= 5) {
                    this.log(`📖 Ligne ${index + 1}: "${parsedItem.fullText}"`);
                    this.log(`  - Série: "${parsedItem.serie}"`);
                    this.log(`  - Numéro: "${parsedItem.numero}"`);
                    this.log(`  - Titre: "${parsedItem.titre}"`);
                }

                if (this.isInWishlist(parsedItem)) {
                    this.highlightRow(row);
                    highlightedCount++;
                    this.log(`🎯 BD trouvée dans la wishlist: "${parsedItem.fullText}"`);
                }
            }
        });

        this.log(`✅ Analyse terminée: ${processedCount} BD analysées, ${highlightedCount} surlignées`);
    }

    isInWishlist(parsedItem) {
        const match = this.parsedWishlist.find(wishlistItem => {
            // Construire le texte de la wishlist à matcher
            let wishlistText = wishlistItem.serie;
            if (wishlistItem.numero) {
                wishlistText += ` -${wishlistItem.numero}-`;
            }
            if (wishlistItem.titre) {
                wishlistText += ` ${wishlistItem.titre}`;
            }

            // Normaliser le texte de la wishlist
            const normalizedWishlist = this.normalizeTitle(wishlistText);

            // Comparer avec le texte normalisé de l'item
            if (normalizedWishlist === parsedItem.normalizedText) {
                this.log(`🎯 Match exact: "${wishlistText}" ↔ "${parsedItem.fullText}"`);
                return true;
            }

            // Aucun match trouvé
            return false;
        });

        return !!match;
    }

    highlightRow(row) {
        // Supprimer les highlights existants
        row.classList.remove('wishlist-highlight');

        // Ajouter le highlight
        row.classList.add('wishlist-highlight');

        // Ajouter un indicateur visuel
        const firstCell = row.querySelector('td:first-child');
        if (firstCell && !firstCell.querySelector('.wishlist-indicator')) {
            const indicator = document.createElement('span');
            indicator.className = 'wishlist-indicator';
            indicator.textContent = '💸';
            indicator.title = 'Dans votre wishlist !';
            firstCell.appendChild(indicator);
            this.log('✨ Indicateur visuel ajouté à la ligne');
        }
    }
}

// Initialiser le highlighteur quand la page est chargée
console.log('[SurligneWishlist] �� Extension Surligne Wishlist chargée');

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        console.log('[SurligneWishlist] 📄 Page en cours de chargement, attente de DOMContentLoaded...');
        new WishlistHighlighter();
    });
} else {
    console.log('[SurligneWishlist] 📄 Page déjà chargée, initialisation immédiate...');
    new WishlistHighlighter();
}

// Ajouter les styles CSS pour le highlighting
const style = document.createElement('style');
style.textContent = `
  .wishlist-highlight {
    background-color: #fff3cd !important;
    border-left: 4px solid #ffc107 !important;
  }
  
  .wishlist-indicator {
    margin-left: 8px;
    font-size: 16px;
    cursor: help;
  }
  
  .wishlist-highlight:hover {
    background-color: #ffeaa7 !important;
  }
`;
document.head.appendChild(style);

