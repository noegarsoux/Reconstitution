// Variables globales
let sourceImg;
let destImg;
let paintImg;
let reconstitutionCanvas;
let tiles = [];
let tileCount = 10;
let currentTool = 'brush'; // 'brush' ou 'erase'
let brushSize = 5;
let tileSeparation = 1; // Épaisseur de séparation entre les tiles (0 = aucune)
let isDrawing = false;
let usedTiles = new Set();

// Initialisation
function setup() {
    let canvasContainer = select('#canvas-container');
    // Canvas plus grand pour mieux voir les détails
    reconstitutionCanvas = createCanvas(1200, 900);
    reconstitutionCanvas.parent(canvasContainer);
    background(20); // Fond sombre pour le dark mode
    
    // Événements pour les fichiers
    select('#sourceImage').changed(loadSourceImage);
    select('#destImage').changed(loadDestImage);
    select('#paintImage').changed(loadPaintImage);
    
    // Événements pour les contrôles
    select('#tileCount').changed(updateTileCount);
    select('#brushTool').mousePressed(() => {
        currentTool = 'brush';
        select('#brushTool').elt.classList.add('active');
        select('#eraseTool').elt.classList.remove('active');
    });
    select('#eraseTool').mousePressed(() => {
        currentTool = 'erase';
        select('#eraseTool').elt.classList.add('active');
        select('#brushTool').elt.classList.remove('active');
    });
    select('#generateBtn').mousePressed(generateReconstitution);
    select('#exportBtn').mousePressed(exportHighQuality);
    
    // Mise à jour de l'affichage du nombre de tiles
    select('#tileCount').input(() => {
        let val = select('#tileCount').value();
        select('#tileCountValue').html(val);
        tileCount = int(val);
    });
    
    // Mise à jour de la taille du pinceau avec le curseur
    select('#brushSizeSlider').input(() => {
        let val = select('#brushSizeSlider').value();
        brushSize = int(val);
        select('#brushSize').html(brushSize);
    });
    
    // Mise à jour de la séparation entre tiles (mise à jour en temps réel et fluide)
    let separationUpdatePending = false;
    select('#tileSeparation').input(() => {
        let val = select('#tileSeparation').value();
        tileSeparation = int(val);
        select('#tileSeparationValue').html(tileSeparation);
        
        // Redessiner les séparations en temps réel si une reconstitution existe
        if (window.tileMap && !separationUpdatePending) {
            separationUpdatePending = true;
            // Utiliser requestAnimationFrame pour une mise à jour fluide
            requestAnimationFrame(() => {
                redrawTileSeparations();
                separationUpdatePending = false;
            });
        }
    });
    
    textAlign(CENTER, CENTER);
    textSize(16);
    fill(100);
    text("Chargez une image source et une image destination", width/2, height/2);
}

function draw() {
    // Pas besoin de redessiner à chaque frame si on n'est pas en train de dessiner
    // Le dessin se fait dans drawOnCanvas() qui est appelé lors du clic
}

function mousePressed() {
    if (mouseButton === LEFT && 
        mouseX >= 0 && mouseX <= width && 
        mouseY >= 0 && mouseY <= height) {
        isDrawing = true;
        drawOnCanvas();
    }
}

function mouseDragged() {
    if (isDrawing && mouseButton === LEFT) {
        drawOnCanvas();
    }
}

function mouseReleased() {
    isDrawing = false;
}

// Chargement de l'image source
function loadSourceImage() {
    let file = select('#sourceImage').elt.files[0];
    if (file) {
        let reader = new FileReader();
        reader.onload = function(e) {
            sourceImg = loadImage(e.target.result, () => {
                console.log("Image source chargée");
            });
        };
        reader.readAsDataURL(file);
    }
}

// Chargement de l'image destination
function loadDestImage() {
    let file = select('#destImage').elt.files[0];
    if (file) {
        let reader = new FileReader();
        reader.onload = function(e) {
            destImg = loadImage(e.target.result, () => {
                console.log("Image destination chargée");
            });
        };
        reader.readAsDataURL(file);
    }
}

// Chargement de l'image pour peindre
function loadPaintImage() {
    let file = select('#paintImage').elt.files[0];
    if (file) {
        let reader = new FileReader();
        reader.onload = function(e) {
            paintImg = loadImage(e.target.result, () => {
                console.log("Image pour peindre chargée");
                // Préparer l'image redimensionnée si on a déjà une reconstitution
                if (window.tileMap && window.destDisplayWidth && window.destDisplayHeight) {
                    preparePaintImage();
                }
            });
        };
        reader.readAsDataURL(file);
    }
}

// Préparer l'image de peinture redimensionnée pour l'alignement parfait
function preparePaintImage() {
    if (!paintImg || !window.destDisplayWidth || !window.destDisplayHeight) return;
    
    // Créer une version redimensionnée de l'image de peinture pour correspondre à la destination
    window.paintImgResized = createImage(int(window.destDisplayWidth), int(window.destDisplayHeight));
    window.paintImgResized.copy(paintImg, 0, 0, paintImg.width, paintImg.height,
                                0, 0, int(window.destDisplayWidth), int(window.destDisplayHeight));
}

// Mise à jour du nombre de tiles
function updateTileCount() {
    tileCount = int(select('#tileCount').value());
    select('#tileCountValue').html(tileCount);
}

// Génération de la reconstitution
function generateReconstitution() {
    if (!sourceImg || !destImg) {
        alert("Veuillez charger une image source et une image destination");
        return;
    }
    
    // Réinitialiser
    tiles = [];
    usedTiles = new Set();
    
    // Redimensionner les images pour qu'elles s'adaptent au canvas
    let canvasAspect = width / height;
    let destAspect = destImg.width / destImg.height;
    
    let destDisplayWidth, destDisplayHeight;
    if (destAspect > canvasAspect) {
        destDisplayWidth = width;
        destDisplayHeight = width / destAspect;
    } else {
        destDisplayHeight = height;
        destDisplayWidth = height * destAspect;
    }
    
    // Créer une image redimensionnée de la destination
    let resizedDest = createImage(int(destDisplayWidth), int(destDisplayHeight));
    resizedDest.copy(destImg, 0, 0, destImg.width, destImg.height, 
                     0, 0, int(destDisplayWidth), int(destDisplayHeight));
    
    // Calculer la taille des tiles
    let tileWidth = destDisplayWidth / tileCount;
    let tileHeight = destDisplayHeight / tileCount;
    
    // Décomposer l'image source en tiles (optimisé)
    let sourceTileSize = min(sourceImg.width, sourceImg.height) / tileCount;
    let sourceTiles = [];
    
    // Créer une version réduite de l'image source pour les calculs de couleur (plus rapide)
    let calcSize = int(Math.min(200, Math.max(50, sourceTileSize))); // Taille optimale pour les calculs
    let sourceForCalc = createImage(int(calcSize * tileCount), int(calcSize * tileCount));
    sourceForCalc.copy(sourceImg, 0, 0, sourceImg.width, sourceImg.height,
                       0, 0, int(calcSize * tileCount), int(calcSize * tileCount));
    
    for (let y = 0; y < tileCount; y++) {
        for (let x = 0; x < tileCount; x++) {
            // Image complète pour l'affichage
            let tile = createImage(int(sourceTileSize), int(sourceTileSize));
            let sx = (x * sourceImg.width) / tileCount;
            let sy = (y * sourceImg.height) / tileCount;
            let sw = sourceImg.width / tileCount;
            let sh = sourceImg.height / tileCount;
            tile.copy(sourceImg, int(sx), int(sy), int(sw), int(sh), 0, 0, int(sourceTileSize), int(sourceTileSize));
            
            // Image réduite pour le calcul de couleur (plus rapide)
            let calcTile = createImage(calcSize, calcSize);
            let calcX = x * calcSize;
            let calcY = y * calcSize;
            calcTile.copy(sourceForCalc, calcX, calcY, calcSize, calcSize,
                         0, 0, calcSize, calcSize);
            
            // Calculer la couleur moyenne sur l'image réduite (beaucoup plus rapide)
            let avgColor = calculateAverageColor(calcTile);
            sourceTiles.push({
                image: tile,
                avgColor: avgColor,
                used: false
            });
        }
    }
    
    // Créer le canvas de reconstitution
    background(20); // Fond sombre pour le dark mode
    
    // Pour chaque zone de l'image destination, trouver la meilleure tile
    let tileMap = [];
    
    // Réinitialiser toutes les tiles comme non utilisées
    sourceTiles.forEach(t => t.used = false);
    
    // Créer une copie des tiles disponibles
    let availableTiles = [...sourceTiles];
    
    // Créer une version réduite de l'image destination pour les calculs de couleur (optimisation)
    let calcDestSize = int(Math.min(200, Math.max(50, tileWidth)));
    let destForCalc = createImage(int(calcDestSize * tileCount), int(calcDestSize * tileCount));
    destForCalc.copy(resizedDest, 0, 0, int(destDisplayWidth), int(destDisplayHeight),
                     0, 0, int(calcDestSize * tileCount), int(calcDestSize * tileCount));
    
    for (let dy = 0; dy < tileCount; dy++) {
        let row = [];
        for (let dx = 0; dx < tileCount; dx++) {
            // Extraire la zone correspondante de l'image destination (version réduite pour calcul)
            let calcDestTile = createImage(calcDestSize, calcDestSize);
            let calcX = dx * calcDestSize;
            let calcY = dy * calcDestSize;
            calcDestTile.copy(destForCalc, calcX, calcY, calcDestSize, calcDestSize,
                             0, 0, calcDestSize, calcDestSize);
            
            // Calculer la couleur moyenne de cette zone (sur version réduite)
            let destAvgColor = calculateAverageColor(calcDestTile);
            
            // Trouver la tile source la plus proche en couleur
            let bestTile = findBestMatchingTile(availableTiles, destAvgColor);
            
            // Marquer la tile comme utilisée et la retirer de la liste disponible
            bestTile.used = true;
            let index = availableTiles.indexOf(bestTile);
            if (index > -1) {
                availableTiles.splice(index, 1);
            }
            
            // Si on a utilisé toutes les tiles, réinitialiser la liste
            if (availableTiles.length === 0) {
                availableTiles = sourceTiles.filter(t => !t.used);
                if (availableTiles.length === 0) {
                    // Toutes les tiles sont utilisées, on peut réutiliser
                    sourceTiles.forEach(t => t.used = false);
                    availableTiles = [...sourceTiles];
                }
            }
            
            // Calculer les positions pour l'affichage
            let sx = dx * tileWidth;
            let sy = dy * tileHeight;
            
            // Dessiner la tile
            image(bestTile.image, sx, sy, tileWidth, tileHeight);
            
            // Les séparations seront dessinées après si nécessaire (pour performance)
            
            // Stocker les informations pour le pinceau/gomme
            row.push({
                tile: bestTile.image,
                x: sx,
                y: sy,
                width: tileWidth,
                height: tileHeight,
                originalTile: bestTile,
                originalImage: bestTile.image
            });
        }
        tileMap.push(row);
    }
    
    // Dessiner toutes les séparations d'un coup après avoir dessiné toutes les tiles
    if (tileSeparation > 0) {
        push();
        stroke(0);
        strokeWeight(tileSeparation);
        noFill();
        for (let dy = 0; dy < tileCount; dy++) {
            for (let dx = 0; dx < tileCount; dx++) {
                let sx = dx * tileWidth;
                let sy = dy * tileHeight;
                rect(sx, sy, tileWidth, tileHeight);
            }
        }
        pop();
    }
    
    // Stocker la tileMap pour les outils de peinture
    window.tileMap = tileMap;
    window.sourceTiles = sourceTiles;
    window.destDisplayWidth = destDisplayWidth;
    window.destDisplayHeight = destDisplayHeight;
    
    // Préparer l'image de peinture si elle est déjà chargée
    if (paintImg) {
        preparePaintImage();
    }
}

// Calculer la couleur moyenne d'une image (optimisé avec échantillonnage)
function calculateAverageColor(img) {
    img.loadPixels();
    let r = 0, g = 0, b = 0;
    let pixelCount = 0;
    
    // Échantillonnage pour optimiser : prendre 1 pixel sur N selon la taille
    let step = Math.max(1, Math.floor(img.width * img.height / 1000)); // Max 1000 pixels échantillonnés
    let totalPixels = img.pixels.length / 4;
    
    for (let i = 0; i < totalPixels; i += step) {
        let idx = i * 4;
        r += img.pixels[idx];
        g += img.pixels[idx + 1];
        b += img.pixels[idx + 2];
        pixelCount++;
    }
    
    return {
        r: r / pixelCount,
        g: g / pixelCount,
        b: b / pixelCount
    };
}

// Trouver la tile source la plus proche en couleur (optimisé)
function findBestMatchingTile(availableTiles, targetColor) {
    let bestTile = null;
    let minDistanceSquared = Infinity;
    
    // Chercher parmi les tiles disponibles (utiliser distance au carré pour éviter sqrt)
    for (let tile of availableTiles) {
        if (!tile.used) {
            let distanceSquared = colorDistanceSquared(tile.avgColor, targetColor);
            if (distanceSquared < minDistanceSquared) {
                minDistanceSquared = distanceSquared;
                bestTile = tile;
            }
        }
    }
    
    // Si aucune tile disponible, prendre la meilleure parmi toutes
    if (bestTile === null && availableTiles.length > 0) {
        minDistanceSquared = Infinity;
        for (let tile of availableTiles) {
            let distanceSquared = colorDistanceSquared(tile.avgColor, targetColor);
            if (distanceSquared < minDistanceSquared) {
                minDistanceSquared = distanceSquared;
                bestTile = tile;
            }
        }
    }
    
    return bestTile;
}

// Calculer la distance au carré entre deux couleurs (optimisé : pas de sqrt)
function colorDistanceSquared(c1, c2) {
    let dr = c1.r - c2.r;
    let dg = c1.g - c2.g;
    let db = c1.b - c2.b;
    return dr * dr + dg * dg + db * db;
}

// Calculer la distance entre deux couleurs (pour compatibilité)
function colorDistance(c1, c2) {
    return Math.sqrt(colorDistanceSquared(c1, c2));
}

// Dessiner sur le canvas avec le pinceau ou la gomme
function drawOnCanvas() {
    if (!window.tileMap) return;
    
    let tileWidth = window.destDisplayWidth / tileCount;
    let tileHeight = window.destDisplayHeight / tileCount;
    
    // Trouver les tiles affectées par le pinceau/gomme
    let radius = brushSize;
    
    // Utiliser un Set pour éviter de traiter la même tile plusieurs fois
    let affectedTiles = new Set();
    
    // Vérifier toutes les tiles dans le rayon
    for (let dy = 0; dy < tileCount; dy++) {
        for (let dx = 0; dx < tileCount; dx++) {
            let tileInfo = window.tileMap[dy][dx];
            let tileCenterX = tileInfo.x + tileWidth / 2;
            let tileCenterY = tileInfo.y + tileHeight / 2;
            
            let distance = dist(mouseX, mouseY, tileCenterX, tileCenterY);
            
            if (distance < radius) {
                let key = `${dx}-${dy}`;
                if (!affectedTiles.has(key)) {
                    affectedTiles.add(key);
                    
                    if (currentTool === 'brush' && paintImg) {
                        // Préparer l'image redimensionnée si nécessaire
                        if (!window.paintImgResized || 
                            window.paintImgResized.width !== window.destDisplayWidth ||
                            window.paintImgResized.height !== window.destDisplayHeight) {
                            preparePaintImage();
                        }
                        
                        // Extraire la tile correspondante de l'image de peinture redimensionnée
                        // pour un alignement parfait avec les tiles de destination
                        let paintTile = createImage(int(tileWidth), int(tileHeight));
                        let sx = int(tileInfo.x); // Position exacte dans l'image redimensionnée
                        let sy = int(tileInfo.y);
                        
                        // Copier la zone correspondante de l'image redimensionnée
                        paintTile.copy(window.paintImgResized, sx, sy, 
                                      int(tileWidth), int(tileHeight),
                                      0, 0, int(tileWidth), int(tileHeight));
                        
                        // Dessiner la tile peinte
                        image(paintTile, tileInfo.x, tileInfo.y, tileWidth, tileHeight);
                        
                        // Dessiner les lignes de séparation si séparation > 0
                        if (tileSeparation > 0) {
                            stroke(0);
                            strokeWeight(tileSeparation);
                            noFill();
                            rect(tileInfo.x, tileInfo.y, tileWidth, tileHeight);
                        }
                        
                        tileInfo.tile = paintTile;
                    } else if (currentTool === 'erase') {
                        // Restaurer avec la tile originale
                        image(tileInfo.originalImage, tileInfo.x, tileInfo.y, 
                             tileWidth, tileHeight);
                        
                        // Dessiner les lignes de séparation si séparation > 0
                        if (tileSeparation > 0) {
                            stroke(0);
                            strokeWeight(tileSeparation);
                            noFill();
                            rect(tileInfo.x, tileInfo.y, tileWidth, tileHeight);
                        }
                        
                        tileInfo.tile = tileInfo.originalImage;
                    }
                }
            }
        }
    }
}

// Redessiner les séparations entre les tiles (version optimisée et dynamique)
function redrawTileSeparations() {
    if (!window.tileMap) return;
    
    // Pour un rendu dynamique, on redessine toutes les tiles avec les nouvelles séparations
    // Cela garantit un rendu propre et cohérent
    let tileWidth = window.destDisplayWidth / tileCount;
    let tileHeight = window.destDisplayHeight / tileCount;
    
    // Effacer le canvas
    background(20);
    
    // Redessiner toutes les tiles
    for (let dy = 0; dy < tileCount; dy++) {
        for (let dx = 0; dx < tileCount; dx++) {
            let tileInfo = window.tileMap[dy][dx];
            // Dessiner la tile
            image(tileInfo.tile, tileInfo.x, tileInfo.y, tileWidth, tileHeight);
        }
    }
    
    // Dessiner les séparations si nécessaire (après toutes les tiles pour performance)
    if (tileSeparation > 0) {
        push();
        stroke(0);
        strokeWeight(tileSeparation);
        noFill();
        
        // Dessiner toutes les séparations en une seule passe
        for (let dy = 0; dy < tileCount; dy++) {
            for (let dx = 0; dx < tileCount; dx++) {
                let tileInfo = window.tileMap[dy][dx];
                rect(tileInfo.x, tileInfo.y, tileWidth, tileHeight);
            }
        }
        pop();
    }
}

// Export en haute qualité
function exportHighQuality() {
    if (!window.tileMap) {
        alert("Générez d'abord une reconstitution");
        return;
    }
    
    // Créer un canvas haute résolution
    let scale = 4; // Multiplicateur de qualité
    let highResCanvas = createGraphics(
        window.destDisplayWidth * scale, 
        window.destDisplayHeight * scale
    );
    
    let tileWidth = window.destDisplayWidth / tileCount;
    let tileHeight = window.destDisplayHeight / tileCount;
    
    // Redessiner à haute résolution
    for (let dy = 0; dy < tileCount; dy++) {
        for (let dx = 0; dx < tileCount; dx++) {
            let tileInfo = window.tileMap[dy][dx];
            let x = tileInfo.x * scale;
            let y = tileInfo.y * scale;
            let w = tileWidth * scale;
            let h = tileHeight * scale;
            
            // Utiliser l'image originale de la tile pour une meilleure qualité
            let tileToUse = tileInfo.tile;
            if (tileToUse) {
                highResCanvas.image(tileToUse, x, y, w, h);
            }
        }
    }
    
    // Télécharger l'image
    // Dans p5.js, on peut utiliser save() directement sur le graphics
    let filename = 'reconstitution-hd.png';
    highResCanvas.loadPixels();
    // Créer un lien de téléchargement
    let link = document.createElement('a');
    link.download = filename;
    link.href = highResCanvas.canvas.toDataURL('image/png');
    link.click();
}


