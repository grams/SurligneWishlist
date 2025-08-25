document.addEventListener('DOMContentLoaded', function () {
    console.log('[SurligneWishlist] 🚀 Interface popup chargée');

    const csvFileInput = document.getElementById('csvFile');
    const wishlistPreview = document.getElementById('wishlistPreview');
    const saveButton = document.getElementById('save');
    const clearButton = document.getElementById('clear');
    const statusDiv = document.getElementById('status');

    let parsedWishlist = [];

    // Charger la wishlist sauvegardée
    chrome.storage.local.get(null, function (result) {
        console.log('[SurligneWishlist] 🔍 Chargement de la wishlist depuis le stockage...');

        // Vérifier d'abord s'il y a un index global
        if (result.wishlist_index) {
            try {
                const index = JSON.parse(result.wishlist_index);
                console.log(`[SurligneWishlist] 📋 Index trouvé: ${index.count} items, ${(index.totalSize / 1024).toFixed(2)} KB`);

                // Charger tous les items individuels
                parsedWishlist = [];
                Object.keys(result).forEach(key => {
                    if (key.startsWith('wishlist_item_') && key !== 'wishlist_index') {
                        try {
                            const item = JSON.parse(result[key]);
                            parsedWishlist.push(item);
                        } catch (error) {
                            console.error(`[SurligneWishlist] ❌ Erreur parsing item ${key}:`, error);
                        }
                    }
                });

                console.log(`[SurligneWishlist] ✅ ${parsedWishlist.length} items chargés depuis le stockage`);

            } catch (error) {
                console.error('[SurligneWishlist] ❌ Erreur lors du chargement de l\'index:', error);
                parsedWishlist = [];
            }
        } else if (result.wishlist) {
            // Ancien format : un seul gros JSON
            try {
                console.log('[SurligneWishlist] 🔄 Ancien format détecté, conversion...');
                parsedWishlist = JSON.parse(result.wishlist);

                // Vérifier si c'est l'ancien format (array de strings) et le convertir
                if (Array.isArray(parsedWishlist) && parsedWishlist.length > 0 && typeof parsedWishlist[0] === 'string') {
                    console.log('[SurligneWishlist] 🔄 Conversion de l\'ancien format vers le nouveau...');
                    parsedWishlist = parsedWishlist.map((title, index) => ({
                        id: `legacy_${Date.now()}_${index}`,
                        serie: '',
                        numero: '',
                        titre: title
                    }));
                }

                // Migrer vers le nouveau format par item
                console.log('[SurligneWishlist] 🔄 Migration vers le nouveau format par item...');
                saveButton.click(); // Déclencher la sauvegarde automatique

            } catch (error) {
                console.error('[SurligneWishlist] ❌ Erreur lors du chargement de l\'ancien format:', error);
                parsedWishlist = [];
            }
        } else {
            console.log('[SurligneWishlist] ⚠️ Aucune wishlist trouvée dans le stockage');
            parsedWishlist = [];
        }

        updateWishlistPreview();
    });

    // Écouter la sélection de fichier CSV
    csvFileInput.addEventListener('change', function (event) {
        const file = event.target.files[0];
        if (file) {
            console.log(`[SurligneWishlist] 📁 Fichier sélectionné: ${file.name}`);
            parseCSVFile(file);
        }
    });

    // Sauvegarder la wishlist
    saveButton.addEventListener('click', function () {
        if (parsedWishlist.length === 0) {
            showStatus('Veuillez d\'abord sélectionner un fichier CSV', 'error');
            return;
        }

        console.log(`[SurligneWishlist] 💾 Sauvegarde de la wishlist: ${parsedWishlist.length} titres`);

        // Sauvegarder chaque item individuellement
        const storageData = {};
        let totalSize = 0;
        let successCount = 0;
        let errorCount = 0;

        parsedWishlist.forEach((item, index) => {
            const itemKey = `wishlist_item_${item.id || index}`;
            const itemJson = JSON.stringify(item);
            const itemSize = new Blob([itemJson]).size;

            console.log(`[SurligneWishlist] 📦 Item ${index + 1}: ${itemSize} bytes`);

            // Avec 5MB de stockage local, on peut stocker des items beaucoup plus gros
            storageData[itemKey] = itemJson;
            totalSize += itemSize;
            successCount++;
        });

        // Ajouter un index global pour retrouver tous les items
        storageData.wishlist_index = JSON.stringify({
            count: successCount,
            totalSize: totalSize,
            timestamp: Date.now()
        });

        const totalSizeKB = (totalSize / 1024).toFixed(2);
        console.log(`[SurligneWishlist] 📏 Taille totale: ${totalSizeKB} KB (${successCount} items)`);

        // Avec 5MB de stockage local, tous les items peuvent être sauvegardés
        console.log(`[SurligneWishlist] 📏 Taille totale: ${totalSizeKB} KB (${successCount} items)`);

        chrome.storage.local.set(storageData, function () {
            if (chrome.runtime.lastError) {
                console.error('[SurligneWishlist] ❌ Erreur lors de la sauvegarde:', chrome.runtime.lastError);
                showStatus('Erreur lors de la sauvegarde: ' + chrome.runtime.lastError.message, 'error');
                return;
            }

            showStatus(`Wishlist sauvegardée avec succès ! ${successCount} items 🥳`, 'success');
            console.log('[SurligneWishlist] ✅ Wishlist sauvegardée dans le stockage local Chrome');

            // Notifier le content script de la mise à jour
            chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
                if (tabs[0] && tabs[0].url.includes('bedetheque.com')) {
                    console.log('[SurligneWishlist] 📢 Notification envoyée au content script');
                    chrome.tabs.sendMessage(tabs[0].id, { action: 'wishlistUpdated' });
                } else {
                    console.log('[SurligneWishlist] ⚠️ Aucun onglet Bedetheque actif trouvé');
                }
            });
        });
    });

    // Effacer la wishlist
    clearButton.addEventListener('click', function () {
        console.log('[SurligneWishlist] 🗑️ Suppression de la wishlist');
        parsedWishlist = [];
        updateWishlistPreview();

        // Nettoyer tous les items individuels et l'index
        chrome.storage.local.get(null, function (result) {
            const keysToRemove = [];
            Object.keys(result).forEach(key => {
                if (key.startsWith('wishlist_item_') || key === 'wishlist_index' || key === 'wishlist') {
                    keysToRemove.push(key);
                }
            });

            if (keysToRemove.length > 0) {
                chrome.storage.local.remove(keysToRemove, function () {
                    showStatus('Wishlist effacée', 'success');
                    console.log(`[SurligneWishlist] ✅ ${keysToRemove.length} clés supprimées du stockage local Chrome`);
                });
            } else {
                showStatus('Wishlist effacée', 'success');
                console.log('[SurligneWishlist] ✅ Aucune clé à supprimer');
            }
        });
    });

    function showStatus(message, type) {
        statusDiv.textContent = message;
        statusDiv.className = `status ${type}`;

        setTimeout(() => {
            statusDiv.textContent = '';
            statusDiv.className = 'status';
        }, 3000);
    }

    function parseCSVFile(file) {
        const reader = new FileReader();

        reader.onload = function (e) {
            try {
                const csvContent = e.target.result;
                console.log('[SurligneWishlist] 📄 Contenu CSV lu, début du parsing...');
                console.log('[SurligneWishlist] 📏 Taille du fichier:', csvContent.length, 'caractères');
                console.log('[SurligneWishlist] 📄 Premières 500 caractères:', csvContent.substring(0, 500));

                const lines = csvContent.split('\n');
                console.log('[SurligneWishlist] 📊 Nombre de lignes détectées:', lines.length);
                console.log('[SurligneWishlist] 📝 Première ligne (en-têtes):', lines[0]);

                if (lines.length < 2) {
                    console.error('[SurligneWishlist] ❌ CSV invalide: moins de 2 lignes');
                    showStatus('Fichier CSV invalide: format incorrect', 'error');
                    return;
                }

                // Format fixe : séparateur point-virgule, colonnes connues
                const separator = ';';
                console.log('[SurligneWishlist] 🔍 Format CSV fixe détecté: séparateur point-virgule (;)');

                // Parser les en-têtes avec le séparateur fixe
                const headers = lines[0].split(separator).map(h => h.trim().replace(/"/g, ''));
                console.log('[SurligneWishlist] 📋 En-têtes parsés:', headers.map((h, i) => `${i}: "${h}"`));

                // Index fixes basés sur votre exemple
                const wishlistIndex = 18; // "Wishlist"
                const titleIndex = 5;     // "Titre"
                const serieIndex = 2;     // "Serie"
                const numeroIndex = 3;    // "Num"
                const idIndex = 0;        // "IdAlbum"

                console.log('[SurligneWishlist] 📊 Index des colonnes (format fixe):');
                console.log(`  - Wishlist: ${wishlistIndex} ("${headers[wishlistIndex]}")`);
                console.log(`  - Titre: ${titleIndex} ("${headers[titleIndex]}")`);
                console.log(`  - Série: ${serieIndex} ("${headers[serieIndex]}")`);
                console.log(`  - Numéro: ${numeroIndex} ("${headers[numeroIndex]}")`);
                console.log(`  - ID: ${idIndex} ("${headers[idIndex]}")`);

                // Vérification que les colonnes sont bien présentes
                if (headers[wishlistIndex] !== 'Wishlist') {
                    console.error('[SurligneWishlist] ❌ ERREUR: Colonne Wishlist non trouvée à l\'index 18');
                    console.error('[SurligneWishlist] ❌ En-têtes disponibles:', headers);
                    showStatus('Format CSV invalide: colonne Wishlist manquante', 'error');
                    return;
                }

                if (headers[titleIndex] !== 'Titre') {
                    console.error('[SurligneWishlist] ❌ ERREUR: Colonne Titre non trouvée à l\'index 5');
                    showStatus('Format CSV invalide: colonne Titre manquante', 'error');
                    return;
                }

                parsedWishlist = [];

                console.log(`[SurligneWishlist] 🔍 Début du parsing des ${lines.length - 1} lignes de données...`);

                for (let i = 1; i < lines.length; i++) {
                    const line = lines[i].trim();
                    if (line) {
                        console.log(`[SurligneWishlist] 📖 Traitement ligne ${i}: "${line}"`);

                        // Gérer les virgules dans les champs entre guillemets avec le séparateur fixe
                        const columns = parseCSVLine(line, separator);

                        if (columns.length > Math.max(wishlistIndex, titleIndex)) {
                            const wishlistValue = columns[wishlistIndex].trim();
                            const title = columns[titleIndex].trim().replace(/"/g, '');

                            console.log(`[SurligneWishlist] 📊 Ligne ${i} - Wishlist: "${wishlistValue}", Titre: "${title}"`);

                            if (wishlistValue === '1' && title) {
                                // Extraire les informations essentielles
                                const serie = serieIndex !== -1 ? columns[serieIndex].trim().replace(/"/g, '') : '';
                                const numero = numeroIndex !== -1 ? columns[numeroIndex].trim().replace(/"/g, '') : '';
                                const id = idIndex !== -1 ? columns[idIndex].trim().replace(/"/g, '') : '';

                                console.log(`[SurligneWishlist] ✅ Item wishlist trouvé: Série="${serie}", N°="${numero}", Titre="${title}"`);

                                // Stocker l'item complet sans troncature
                                const wishlistItem = {
                                    id: id || `item_${i}`,
                                    serie: serie,
                                    numero: numero,
                                    titre: title
                                };

                                parsedWishlist.push(wishlistItem);
                            } else {
                                console.log(`[SurligneWishlist] ⚠️ Ligne ${i} ignorée: Wishlist="${wishlistValue}", Titre="${title}"`);
                            }
                        } else {
                            console.log(`[SurligneWishlist] ⚠️ Ligne ${i} ignorée: ${columns.length} colonnes < ${Math.max(wishlistIndex, titleIndex) + 1} requises`);
                        }
                    } else {
                        console.log(`[SurligneWishlist] ⚠️ Ligne ${i} vide, ignorée`);
                    }
                }

                console.log(`[SurligneWishlist] ✅ CSV parsé: ${parsedWishlist.length} titres de wishlist trouvés`);
                updateWishlistPreview();
                showStatus(`CSV parsé avec succès ! ${parsedWishlist.length} titres trouvés 🥳`, 'success');

            } catch (error) {
                console.error('[SurligneWishlist] ❌ Erreur lors du parsing CSV:', error);
                showStatus('Erreur lors du parsing du fichier CSV', 'error');
            }
        };

        reader.readAsText(file, 'UTF-8');
    }

    function parseCSVLine(line, separator = ';') {
        console.log(`[SurligneWishlist] 🔍 Parsing de la ligne: "${line}" avec séparateur "${separator}"`);

        const columns = [];
        let current = '';
        let inQuotes = false;

        for (let i = 0; i < line.length; i++) {
            const char = line[i];

            if (char === '"') {
                inQuotes = !inQuotes;
            } else if (char === separator && !inQuotes) {
                columns.push(current);
                current = '';
            } else {
                current += char;
            }
        }

        columns.push(current);

        console.log(`[SurligneWishlist] 📊 Colonnes parsées (${columns.length}):`, columns.map((col, i) => `${i}: "${col}"`));
        return columns;
    }

    function updateWishlistPreview() {
        if (parsedWishlist.length === 0) {
            wishlistPreview.innerHTML = '<p class="placeholder">Aucun fichier sélectionné</p>';
            return;
        }

        const countDiv = document.createElement('div');
        countDiv.className = 'title-count';
        countDiv.textContent = `${parsedWishlist.length} titre(s) dans votre wishlist`;

        // Calculer et afficher la taille par item (stockage local 5MB)
        let totalSize = 0;

        parsedWishlist.forEach(item => {
            const itemSize = new Blob([JSON.stringify(item)]).size;
            totalSize += itemSize;
        });

        const totalSizeKB = (totalSize / 1024).toFixed(2);
        const avgSizeKB = parsedWishlist.length > 0 ? (totalSize / parsedWishlist.length / 1024).toFixed(2) : '0';
        const limitMB = 5; // Limite du stockage local
        const usedMB = (totalSize / (1024 * 1024)).toFixed(2);

        const sizeDiv = document.createElement('div');
        sizeDiv.className = 'size-info';
        sizeDiv.style.cssText = 'font-size: 11px; color: #666; margin-bottom: 10px; padding: 5px; background: #f0f0f0; border-radius: 3px;';

        if (totalSize > 5 * 1024 * 1024) { // 5MB
            sizeDiv.style.color = '#d32f2f';
            sizeDiv.style.background = '#ffebee';
            sizeDiv.textContent = `⚠️ Taille totale: ${usedMB} MB (dépasse la limite de ${limitMB} MB)`;
        } else {
            sizeDiv.style.color = '#388e3c';
            sizeDiv.style.background = '#e8f5e8';
            sizeDiv.textContent = `✅ ${parsedWishlist.length} items - Taille: ${usedMB} MB / ${limitMB} MB (moyenne: ${avgSizeKB} KB/item)`;
        }

        const titlesDiv = document.createElement('div');
        parsedWishlist.forEach(item => {
            const titleDiv = document.createElement('div');
            titleDiv.className = 'title-item';

            let displayText = item.titre;
            if (item.serie) {
                displayText = `${item.serie}`;
                if (item.numero) {
                    displayText += ` -${item.numero}-`;
                }
                displayText += ` ${item.titre}`;
            }

            titleDiv.textContent = displayText;
            titlesDiv.appendChild(titleDiv);
        });

        wishlistPreview.innerHTML = '';
        wishlistPreview.appendChild(countDiv);
        wishlistPreview.appendChild(sizeDiv);
        wishlistPreview.appendChild(titlesDiv);
    }
});
