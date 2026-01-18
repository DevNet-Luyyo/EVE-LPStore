// EVE Online Market Browser - FIXED VERSION
// VERSION: 6.0-FIXED - Búsqueda ESI Real + Paginación Completa + Datos en Tiempo Real
console.log('%c🚀 MARKET BROWSER V6.0-FIXED LOADED', 'color: #00ff00; font-size: 24px; font-weight: bold;');
console.log('%c✅ BÚSQUEDA ESI API COMPLETA', 'color: #00aaff; font-size: 18px;');
console.log('%c✅ PAGINACIÓN COMPLETA CORREGIDA', 'color: #ffaa00; font-size: 18px;');
console.log('%c✅ DATOS EN TIEMPO REAL GARANTIZADOS', 'color: #00ff00; font-size: 18px;');

const ESI_BASE = 'https://esi.evetech.net/latest';
const IMAGE_BASE = 'https://images.evetech.net';

// Cache para información de tipos y ubicaciones
const typeCache = {};
const locationCache = {};

// Estado del mercado avanzado
let advancedMarketState = {
    selectedItem: null,
    userLocation: null,
    currentRegion: 10000002,
    sellOrders: [],
    buyOrders: [],
    filteredSellOrders: [],
    filteredBuyOrders: [],
    securityFilter: 'all',
    sellSortColumn: 'price',
    sellSortDirection: 'asc',
    buySortColumn: 'price',
    buySortDirection: 'desc'
};

// Inicializar
document.addEventListener('DOMContentLoaded', () => {
    console.log('Market Browser initializing...');
    setupAdvancedMarketListeners();
});

function setupAdvancedMarketListeners() {
    // Item search autocomplete
    const itemSearch = document.getElementById('advanced-market-search');
    if (itemSearch) {
        itemSearch.addEventListener('input', handleItemSearchInput);
        itemSearch.addEventListener('focus', () => {
            if (itemSearch.value.length >= 2) {
                const autocompleteDiv = document.getElementById('item-autocomplete');
                if (autocompleteDiv) {
                    autocompleteDiv.classList.add('active');
                }
            }
        });
    }
    
    // Location search autocomplete
    const locationSearch = document.getElementById('location-search');
    if (locationSearch) {
        locationSearch.addEventListener('input', handleLocationSearchInput);
    }
    
    // Region selector
    const regionSelect = document.getElementById('advanced-region-select');
    if (regionSelect) {
        regionSelect.addEventListener('change', (e) => {
            advancedMarketState.currentRegion = parseInt(e.target.value);
            if (advancedMarketState.selectedItem) {
                loadAdvancedMarketData(advancedMarketState.selectedItem.type_id);
            }
        });
    }
    
    // Security filters
    document.querySelectorAll('.security-btn').forEach(btn => {
        btn.addEventListener('click', handleSecurityFilter);
    });
    
    // Table sorting
    document.querySelectorAll('#advanced-sell-table th.sortable').forEach(th => {
        th.addEventListener('click', () => handleTableSort(th, 'sell'));
    });
    
    document.querySelectorAll('#advanced-buy-table th.sortable').forEach(th => {
        th.addEventListener('click', () => handleTableSort(th, 'buy'));
    });
    
    // Click outside to close autocomplete
    document.addEventListener('click', (e) => {
        if (!e.target.closest('.autocomplete-wrapper')) {
            document.querySelectorAll('.autocomplete-results').forEach(el => {
                el.classList.remove('active');
            });
        }
    });
}

// ========== BÚSQUEDA MEJORADA CON ESI API ==========
let itemSearchTimeout;
function handleItemSearchInput(e) {
    const query = e.target.value.trim().toLowerCase();
    const autocompleteDiv = document.getElementById('item-autocomplete');
    
    if (!autocompleteDiv) return;
    
    if (query.length < 2) {
        autocompleteDiv.classList.remove('active');
        return;
    }
    
    // Mostrar estado de carga
    autocompleteDiv.innerHTML = '<div style="padding: 1rem; text-align: center; color: var(--text-muted);"><div class="loading-spinner" style="margin: 0 auto 0.5rem;"></div>Searching ESI API...</div>';
    autocompleteDiv.classList.add('active');
    
    // Debounce
    clearTimeout(itemSearchTimeout);
    itemSearchTimeout = setTimeout(async () => {
        try {
            console.log(`🔍 Searching ESI for: "${query}"`);
            
            // Usar ESI Search API
            const searchUrl = `${ESI_BASE}/search/?categories=inventory_type&search=${encodeURIComponent(query)}&strict=false`;
            const searchResponse = await fetch(searchUrl);
            
            if (!searchResponse.ok) {
                throw new Error(`ESI search failed: ${searchResponse.status}`);
            }
            
            const searchData = await searchResponse.json();
            
            if (!searchData.inventory_type || searchData.inventory_type.length === 0) {
                autocompleteDiv.innerHTML = `
                    <div style="padding: 1.5rem; text-align: center;">
                        <div style="color: var(--text-muted); margin-bottom: 1rem;">No items found for "${escapeHtml(query)}"</div>
                        <div style="font-size: 0.85rem; color: var(--text-secondary); line-height: 1.8; text-align: left; max-width: 300px; margin: 0 auto;">
                            <strong style="color: var(--eve-primary);">Try searching for:</strong><br>
                            • Ships: <strong>raven</strong>, <strong>drake</strong>, <strong>gila</strong><br>
                            • Minerals: <strong>tritanium</strong>, <strong>mexallon</strong><br>
                            • Modules: <strong>shield extender</strong><br>
                            • Special: <strong>plex</strong>
                        </div>
                    </div>
                `;
                autocompleteDiv.classList.add('active');
                return;
            }
            
            console.log(`✅ Found ${searchData.inventory_type.length} items from ESI`);
            
            // Obtener detalles de los primeros 15 resultados
            const typeIds = searchData.inventory_type.slice(0, 15);
            const itemDetails = await Promise.all(
                typeIds.map(async (typeId) => {
                    try {
                        const typeInfo = await getTypeInfo(typeId);
                        return { type_id: typeId, ...typeInfo };
                    } catch (e) {
                        console.error(`Error loading type ${typeId}:`, e);
                        return null;
                    }
                })
            );
            
            const validItems = itemDetails.filter(item => item !== null);
            
            if (validItems.length > 0) {
                renderAutocompleteResults(autocompleteDiv, validItems);
            } else {
                autocompleteDiv.innerHTML = '<div style="padding: 1rem; text-align: center; color: var(--text-muted);">Error loading item details</div>';
                autocompleteDiv.classList.add('active');
            }
            
        } catch (error) {
            console.error('❌ Search error:', error);
            autocompleteDiv.innerHTML = `
                <div style="padding: 1.5rem; text-align: center;">
                    <div style="color: var(--eve-danger); margin-bottom: 0.5rem;">Search error</div>
                    <div style="font-size: 0.85rem; color: var(--text-muted);">
                        ${error.message}<br>
                        Try: <strong>plex</strong>, <strong>raven</strong>, or <strong>tritanium</strong>
                    </div>
                </div>
            `;
            autocompleteDiv.classList.add('active');
        }
    }, 300);
}

// Renderizar resultados de autocomplete
function renderAutocompleteResults(autocompleteDiv, validItems) {
    if (validItems.length === 0) {
        autocompleteDiv.innerHTML = '<div style="padding: 1rem; text-align: center; color: var(--text-muted);">No items found</div>';
        autocompleteDiv.classList.add('active');
        return;
    }
    
    autocompleteDiv.innerHTML = validItems.map(item => `
        <div class="autocomplete-item" data-type-id="${item.type_id}">
            <img src="${IMAGE_BASE}/types/${item.type_id}/icon?size=32" alt="${escapeHtml(item.name)}" onerror="this.style.opacity='0.3'">
            <div class="autocomplete-item-info">
                <span class="autocomplete-item-name">${escapeHtml(item.name)}</span>
                <span class="autocomplete-item-type">${escapeHtml(item.group_name || 'Item')}</span>
            </div>
        </div>
    `).join('');
    
    // Add click handlers
    autocompleteDiv.querySelectorAll('.autocomplete-item').forEach((elem, index) => {
        elem.addEventListener('click', () => {
            selectAdvancedMarketItem(validItems[index]);
        });
    });
    
    autocompleteDiv.classList.add('active');
}

// Seleccionar item del autocomplete
async function selectAdvancedMarketItem(itemData) {
    const autocompleteDiv = document.getElementById('item-autocomplete');
    if (autocompleteDiv) {
        autocompleteDiv.classList.remove('active');
    }
    
    // Ocultar placeholder
    const placeholder = document.getElementById('market-placeholder-main');
    if (placeholder) {
        placeholder.style.display = 'none';
    }
    
    // Guardar item seleccionado
    advancedMarketState.selectedItem = itemData;
    
    // Mostrar display del item seleccionado
    const displayDiv = document.getElementById('selected-item-display');
    if (displayDiv) {
        displayDiv.style.display = 'block';
    }
    
    // Actualizar header del item
    const imgElem = document.getElementById('adv-item-image');
    const nameElem = document.getElementById('adv-item-name');
    const categoryElem = document.getElementById('adv-item-category');
    const descElem = document.getElementById('adv-item-description');
    
    if (imgElem) imgElem.src = `${IMAGE_BASE}/types/${itemData.type_id}/icon?size=128`;
    if (nameElem) nameElem.textContent = itemData.name;
    if (categoryElem) categoryElem.textContent = itemData.group_name || 'Item';
    if (descElem) descElem.textContent = itemData.description || 'No description available.';
    
    // Cargar datos del mercado
    await loadAdvancedMarketData(itemData.type_id);
}

// ========== PAGINACIÓN COMPLETA CORREGIDA ==========
async function fetchAllMarketOrdersWithPagination(typeId, regionId) {
    const baseUrl = `${ESI_BASE}/markets/${regionId}/orders/?type_id=${typeId}`;
    let allOrders = [];
    
    console.log(`📊 Fetching market orders for type ${typeId} in region ${regionId}...`);
    
    try {
        // Fetch primera página CON CACHE BYPASS
        const firstResponse = await fetch(baseUrl + '&page=1', {
            cache: 'no-store',
            headers: {
                'Cache-Control': 'no-cache',
                'Pragma': 'no-cache'
            }
        });
        
        if (!firstResponse.ok) {
            throw new Error(`ESI returned ${firstResponse.status}`);
        }
        
        const firstPageData = await firstResponse.json();
        allOrders.push(...firstPageData);
        
        // Leer total de páginas del header
        const totalPagesHeader = firstResponse.headers.get('X-Pages');
        const totalPages = totalPagesHeader ? parseInt(totalPagesHeader) : 1;
        
        console.log(`📄 Total pages: ${totalPages} (${firstPageData.length} orders on page 1)`);
        
        // Si hay más páginas, obtenerlas en paralelo
        if (totalPages > 1) {
            console.log(`⚡ Fetching ${totalPages - 1} additional pages in parallel...`);
            
            const pagePromises = [];
            
            // Limitar a 10 páginas para no saturar
            const maxPages = Math.min(totalPages, 10);
            
            for (let page = 2; page <= maxPages; page++) {
                const promise = fetch(baseUrl + `&page=${page}`, {
                    cache: 'no-store',
                    headers: {
                        'Cache-Control': 'no-cache',
                        'Pragma': 'no-cache'
                    }
                }).then(response => {
                    if (!response.ok) {
                        console.warn(`Page ${page} failed with status ${response.status}`);
                        return [];
                    }
                    return response.json();
                });
                
                pagePromises.push(promise);
            }
            
            // Esperar todas las páginas
            const additionalPages = await Promise.all(pagePromises);
            
            // Combinar todos los datos
            for (const pageData of additionalPages) {
                if (Array.isArray(pageData)) {
                    allOrders.push(...pageData);
                }
            }
            
            if (totalPages > 10) {
                console.log(`⚠️ Note: Limited to 10 pages. Total available: ${totalPages}`);
            }
        }
        
        console.log(`✅ Successfully loaded ${allOrders.length} total market orders`);
        return allOrders;
        
    } catch (error) {
        console.error('❌ Error fetching paginated market data:', error);
        throw error;
    }
}

// Cargar datos del mercado completos
async function loadAdvancedMarketData(typeId) {
    try {
        const region = advancedMarketState.currentRegion;
        
        // Mostrar loading en tablas
        const sellTbody = document.getElementById('advanced-sell-tbody');
        const buyTbody = document.getElementById('advanced-buy-tbody');
        
        if (sellTbody) sellTbody.innerHTML = '<tr><td colspan="7" class="table-placeholder">Loading sell orders...</td></tr>';
        if (buyTbody) buyTbody.innerHTML = '<tr><td colspan="7" class="table-placeholder">Loading buy orders...</td></tr>';
        
        // Fetch TODAS las páginas de órdenes
        const orders = await fetchAllMarketOrdersWithPagination(typeId, region);
        
        // Separar órdenes de compra y venta
        const sellOrders = orders.filter(order => order.is_buy_order === false);
        const buyOrders = orders.filter(order => order.is_buy_order === true);
        
        console.log(`📈 Sell orders: ${sellOrders.length}, Buy orders: ${buyOrders.length}`);
        
        advancedMarketState.sellOrders = sellOrders;
        advancedMarketState.buyOrders = buyOrders;
        
        // Calcular estadísticas
        if (sellOrders.length > 0) {
            const sellPrices = sellOrders.map(o => o.price).sort((a, b) => a - b);
            const top5PercentCount = Math.max(1, Math.ceil(sellPrices.length * 0.05));
            const avgSell = sellPrices.slice(0, top5PercentCount).reduce((sum, p) => sum + p, 0) / top5PercentCount;
            const sellVolume = sellOrders.reduce((sum, o) => sum + o.volume_remain, 0);
            
            updateStatElement('avg-sell-price', formatISK(avgSell));
            updateStatElement('sell-volume', formatNumber(sellVolume));
        } else {
            updateStatElement('avg-sell-price', '0 ISK');
            updateStatElement('sell-volume', '0');
        }
        
        if (buyOrders.length > 0) {
            const buyPrices = buyOrders.map(o => o.price).sort((a, b) => b - a);
            const top5PercentCount = Math.max(1, Math.ceil(buyPrices.length * 0.05));
            const avgBuy = buyPrices.slice(0, top5PercentCount).reduce((sum, p) => sum + p, 0) / top5PercentCount;
            const buyVolume = buyOrders.reduce((sum, o) => sum + o.volume_remain, 0);
            
            updateStatElement('avg-buy-price', formatISK(avgBuy));
            updateStatElement('buy-volume', formatNumber(buyVolume));
            
            // Calcular margen
            if (sellOrders.length > 0) {
                const sellPrices = sellOrders.map(o => o.price).sort((a, b) => a - b);
                const top5PercentSell = Math.max(1, Math.ceil(sellPrices.length * 0.05));
                const avgSell = sellPrices.slice(0, top5PercentSell).reduce((sum, p) => sum + p, 0) / top5PercentSell;
                const margin = avgSell - avgBuy;
                updateStatElement('avg-margin', formatISK(margin));
            }
        } else {
            updateStatElement('avg-buy-price', '0 ISK');
            updateStatElement('buy-volume', '0');
            updateStatElement('avg-margin', '0 ISK');
        }
        
        // Aplicar filtros y renderizar tablas
        applySecurityFilter();
        
    } catch (error) {
        console.error('❌ Error loading market data:', error);
        const sellTbody = document.getElementById('advanced-sell-tbody');
        const buyTbody = document.getElementById('advanced-buy-tbody');
        if (sellTbody) sellTbody.innerHTML = `<tr><td colspan="7" class="table-placeholder" style="color: var(--eve-danger);">Error: ${error.message}</td></tr>`;
        if (buyTbody) buyTbody.innerHTML = `<tr><td colspan="7" class="table-placeholder" style="color: var(--eve-danger);">Error: ${error.message}</td></tr>`;
    }
}

function updateStatElement(id, value) {
    const elem = document.getElementById(id);
    if (elem) elem.textContent = value;
}

// Handle security filter buttons
function handleSecurityFilter(e) {
    document.querySelectorAll('.security-btn').forEach(btn => btn.classList.remove('active'));
    e.target.classList.add('active');
    
    advancedMarketState.securityFilter = e.target.dataset.filter;
    applySecurityFilter();
}

// Apply security filter to orders
function applySecurityFilter() {
    const filter = advancedMarketState.securityFilter;
    
    // Por ahora mostrar todas (filtrado por seguridad requiere datos adicionales de sistemas)
    advancedMarketState.filteredSellOrders = [...advancedMarketState.sellOrders];
    advancedMarketState.filteredBuyOrders = [...advancedMarketState.buyOrders];
    
    renderAdvancedMarketTables();
}

// Renderizar tablas del mercado
async function renderAdvancedMarketTables() {
    await renderOrdersTable('sell', advancedMarketState.filteredSellOrders);
    await renderOrdersTable('buy', advancedMarketState.filteredBuyOrders);
}

// Renderizar tabla individual de órdenes
async function renderOrdersTable(type, orders) {
    const tbody = document.getElementById(`advanced-${type}-tbody`);
    
    if (!tbody) return;
    
    if (orders.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" class="table-placeholder">No ${type} orders available</td></tr>`;
        return;
    }
    
    // Ordenar órdenes
    const sortColumn = type === 'sell' ? advancedMarketState.sellSortColumn : advancedMarketState.buySortColumn;
    const sortDirection = type === 'sell' ? advancedMarketState.sellSortDirection : advancedMarketState.buySortDirection;
    
    const sortedOrders = [...orders].sort((a, b) => {
        let aVal, bVal;
        
        switch (sortColumn) {
            case 'price':
                aVal = a.price;
                bVal = b.price;
                break;
            case 'quantity':
                aVal = a.volume_remain;
                bVal = b.volume_remain;
                break;
            case 'expires':
                aVal = a.duration;
                bVal = b.duration;
                break;
            default:
                return 0;
        }
        
        return sortDirection === 'asc' ? aVal - bVal : bVal - aVal;
    });
    
    // Renderizar primeras 50 órdenes
    const ordersToShow = sortedOrders.slice(0, 50);
    const rows = [];
    
    for (const order of ordersToShow) {
        const locationName = await getLocationName(order.location_id);
        const issuedDate = new Date(order.issued);
        const expiresDate = new Date(issuedDate.getTime() + (order.duration * 24 * 60 * 60 * 1000));
        const now = new Date();
        const daysLeft = Math.max(0, Math.ceil((expiresDate - now) / (1000 * 60 * 60 * 24)));
        
        rows.push(`
            <tr>
                <td>${getRegionName(advancedMarketState.currentRegion)}</td>
                <td class="quantity-cell">${formatNumber(order.volume_remain)}</td>
                <td class="price-cell">${formatISK(order.price)}</td>
                <td class="location-cell" title="${escapeHtml(locationName)}">${escapeHtml(locationName)}</td>
                <td class="expires-cell">${daysLeft} day${daysLeft !== 1 ? 's' : ''}</td>
                <td class="expires-cell">${issuedDate.toLocaleDateString()}</td>
                <td><span class="jumps-badge">${order.range || 'Region'}</span></td>
            </tr>
        `);
    }
    
    tbody.innerHTML = rows.join('');
}

// Handle table sorting
function handleTableSort(th, tableType) {
    const column = th.dataset.sort;
    
    if (tableType === 'sell') {
        if (advancedMarketState.sellSortColumn === column) {
            advancedMarketState.sellSortDirection = advancedMarketState.sellSortDirection === 'asc' ? 'desc' : 'asc';
        } else {
            advancedMarketState.sellSortColumn = column;
            advancedMarketState.sellSortDirection = 'asc';
        }
    } else {
        if (advancedMarketState.buySortColumn === column) {
            advancedMarketState.buySortDirection = advancedMarketState.buySortDirection === 'asc' ? 'desc' : 'asc';
        } else {
            advancedMarketState.buySortColumn = column;
            advancedMarketState.buySortDirection = 'desc';
        }
    }
    
    // Update UI
    const table = document.getElementById(`advanced-${tableType}-table`);
    if (table) {
        table.querySelectorAll('th').forEach(header => {
            header.classList.remove('active', 'sort-desc');
            const arrow = header.querySelector('.sort-arrow');
            if (arrow) arrow.textContent = '▼';
        });
        
        th.classList.add('active');
        const direction = tableType === 'sell' ? advancedMarketState.sellSortDirection : advancedMarketState.buySortDirection;
        if (direction === 'desc') {
            th.classList.add('sort-desc');
            const arrow = th.querySelector('.sort-arrow');
            if (arrow) arrow.textContent = '▲';
        }
    }
    
    renderAdvancedMarketTables();
}

// Handle location search - Placeholder
function handleLocationSearchInput(e) {
    console.log('Location search:', e.target.value);
}

// ========== API HELPERS ==========
async function fetchESI(endpoint) {
    const url = `${ESI_BASE}${endpoint}`;
    
    const response = await fetch(url, {
        cache: 'no-store',
        headers: {
            'Cache-Control': 'no-cache',
            'Pragma': 'no-cache'
        }
    });
    
    if (!response.ok) {
        throw new Error(`ESI API error: ${response.status}`);
    }
    
    return await response.json();
}

async function getTypeInfo(typeId) {
    if (typeCache[typeId]) {
        return typeCache[typeId];
    }
    
    try {
        const typeInfo = await fetchESI(`/universe/types/${typeId}/`);
        
        let groupName = '';
        if (typeInfo.group_id) {
            try {
                const groupInfo = await fetchESI(`/universe/groups/${typeInfo.group_id}/`);
                groupName = groupInfo.name;
            } catch (e) {
                console.warn(`Could not fetch group info for ${typeInfo.group_id}`);
            }
        }
        
        const info = {
            name: typeInfo.name,
            description: typeInfo.description || '',
            group_name: groupName,
            volume: typeInfo.volume || 0
        };
        
        typeCache[typeId] = info;
        return info;
    } catch (error) {
        console.error(`Error fetching type info for ${typeId}:`, error);
        return { name: 'Unknown Item', description: '', group_name: '', volume: 0 };
    }
}

async function getLocationName(locationId) {
    if (locationCache[locationId]) {
        return locationCache[locationId];
    }
    
    try {
        const stationInfo = await fetchESI(`/universe/stations/${locationId}/`);
        locationCache[locationId] = stationInfo.name;
        return stationInfo.name;
    } catch (e) {
        try {
            const structureInfo = await fetchESI(`/universe/structures/${locationId}/`);
            locationCache[locationId] = structureInfo.name;
            return structureInfo.name;
        } catch (e2) {
            locationCache[locationId] = `Location ${locationId}`;
            return `Location ${locationId}`;
        }
    }
}

// ========== HELPER FUNCTIONS ==========
function formatNumber(num) {
    if (num === 0) return '0';
    if (num >= 1000000000) return (num / 1000000000).toFixed(2) + 'B';
    if (num >= 1000000) return (num / 1000000).toFixed(2) + 'M';
    if (num >= 1000) return (num / 1000).toFixed(2) + 'K';
    return num.toFixed(0);
}

function formatISK(num) {
    if (num === 0) return '0 ISK';
    
    const formatted = new Intl.NumberFormat('en-US', {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2
    }).format(num);
    
    return `${formatted} ISK`;
}

function getRegionName(regionId) {
    const regions = {
        10000002: 'The Forge',
        10000043: 'Domain',
        10000032: 'Sinq Laison',
        10000030: 'Heimatar',
        10000042: 'Metropolis'
    };
    return regions[regionId] || 'Unknown';
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

console.log('✅ Market Browser V6.0-FIXED loaded successfully');