// EVE Online ESI API Configuration
const ESI_BASE = 'https://esi.evetech.net/latest';
const IMAGE_BASE = 'https://images.evetech.net';

// State Protectorate Corporation ID (Caldari Militia)
const CALDARI_MILITIA_ID = 1000180;

// Default region for market data (The Forge - Jita)
let currentRegion = 10000002;

// Application State
let lpOffers = [];
let filteredOffers = [];
let selectedOffer = null;
let selectedQuantity = 20; // Default to 20 items (typically 1 package for most offers)
let marketOrders = { sell: [], buy: [] };
let marketHistory = [];

// Cache for type information
const typeCache = {};
const locationCache = {};

// Initialize Application
document.addEventListener('DOMContentLoaded', async () => {
    console.log('EVE LP Calculator initializing...');
    
    // Setup event listeners
    setupEventListeners();
    
    // Show initial loading state
    const loadingOverlay = document.getElementById('loading-overlay');
    if (loadingOverlay) {
        loadingOverlay.classList.remove('hidden');
    }
    
    try {
        // Load LP Store offers
        await loadLPStore();
        
        // Hide loading overlay
        if (loadingOverlay) {
            loadingOverlay.classList.add('hidden');
        }
    } catch (error) {
        console.error('Failed to initialize:', error);
        if (loadingOverlay) {
            loadingOverlay.innerHTML = `
                <div class="loading-state">
                    <svg class="placeholder-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" style="stroke: var(--eve-danger); width: 64px; height: 64px;">
                        <circle cx="12" cy="12" r="10" stroke-width="2"/>
                        <path d="M12 8v4M12 16h.01" stroke-width="2"/>
                    </svg>
                    <p style="color: var(--eve-danger); font-size: 1.2rem; margin-top: 1rem;">Failed to load LP Store</p>
                    <p style="color: var(--text-muted); margin-top: 0.5rem;">Error: ${error.message}</p>
                    <button onclick="location.reload()" style="margin-top: 2rem; padding: 0.75rem 2rem; background: var(--eve-primary); border: none; border-radius: 6px; color: var(--bg-darker); font-weight: 600; cursor: pointer;">Retry</button>
                </div>
            `;
        }
    }
});

// Setup Event Listeners
function setupEventListeners() {
    // Search and filter
    document.getElementById('search-offers').addEventListener('input', handleSearch);
    document.getElementById('sort-offers').addEventListener('change', handleSort);
    document.getElementById('region-select').addEventListener('change', handleRegionChange);
    
    // Calculator quantity controls
    document.querySelectorAll('.qty-btn').forEach(btn => {
        btn.addEventListener('click', handleQuantityButton);
    });
    
    document.getElementById('quantity-input').addEventListener('input', handleQuantityInput);
    
    document.querySelectorAll('.quick-btn').forEach(btn => {
        btn.addEventListener('click', handleQuickQuantity);
    });
    
    // Close calculator
    document.getElementById('close-calculator').addEventListener('click', () => {
        selectedOffer = null;
        document.querySelectorAll('.offer-card').forEach(card => {
            card.classList.remove('selected');
        });
    });
    
    // Market tabs
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', handleTabSwitch);
    });
    
    // Market mode switching
    document.querySelectorAll('.mode-tab-btn').forEach(btn => {
        btn.addEventListener('click', handleModeSwitch);
    });
    
    // General market search
    document.getElementById('market-search-btn').addEventListener('click', handleMarketSearch);
    document.getElementById('market-search-input').addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            handleMarketSearch();
        }
    });
}

// Load LP Store Offers
async function loadLPStore() {
    try {
        console.log('Loading LP Store offers...');
        
        // Get corporation info
        const corpInfo = await fetchESI(`/corporations/${CALDARI_MILITIA_ID}/`);
        document.getElementById('corp-name').textContent = corpInfo.name;
        console.log('Corporation loaded:', corpInfo.name);
        
        // Get LP store offers
        const offers = await fetchESI(`/loyalty/stores/${CALDARI_MILITIA_ID}/offers/`);
        console.log(`Found ${offers.length} LP offers`);
        document.getElementById('total-offers').textContent = offers.length;
        
        // Update loading message
        const loadingOverlay = document.getElementById('loading-overlay');
        if (loadingOverlay) {
            loadingOverlay.querySelector('p').textContent = `Processing ${offers.length} offers...`;
        }
        
        // Process offers with type information - do it in batches
        const processedOffers = [];
        const batchSize = 10;
        
        for (let i = 0; i < offers.length; i += batchSize) {
            const batch = offers.slice(i, i + batchSize);
            
            const batchProcessed = await Promise.all(
                batch.map(async (offer) => {
                    try {
                        const typeInfo = await getTypeInfo(offer.type_id);
                        
                        // Quick market price check (just for initial display)
                        let marketPrice = 0;
                        let totalIskCost = offer.isk_cost || 0;
                        
                        // Calculate basic metrics
                        const revenue = marketPrice * offer.quantity;
                        const profit = revenue - totalIskCost;
                        const iskPerLP = offer.lp_cost > 0 ? profit / offer.lp_cost : 0;
                        
                        return {
                            ...offer,
                            type_info: typeInfo,
                            market_price: marketPrice,
                            total_cost: totalIskCost,
                            estimated_profit: profit,
                            isk_per_lp: iskPerLP
                        };
                    } catch (error) {
                        console.warn(`Error processing offer ${offer.offer_id}:`, error);
                        return null;
                    }
                })
            );
            
            // Add processed batch
            processedOffers.push(...batchProcessed.filter(o => o !== null));
            
            // Update UI with current batch
            lpOffers = processedOffers;
            filteredOffers = [...lpOffers];
            renderOffers();
            
            // Update progress
            if (loadingOverlay) {
                const progress = Math.round((i + batch.length) / offers.length * 100);
                loadingOverlay.querySelector('.loading-subtext').textContent = `Processed ${i + batch.length} of ${offers.length} offers (${progress}%)`;
            }
            
            console.log(`Processed batch ${Math.floor(i / batchSize) + 1}, total: ${processedOffers.length}`);
        }
        
        console.log('All offers processed:', processedOffers.length);
        
    } catch (error) {
        console.error('Error loading LP Store:', error);
        throw error;
    }
}

// Render Offers Grid
function renderOffers() {
    const grid = document.getElementById('offers-grid');
    
    if (filteredOffers.length === 0 && lpOffers.length === 0) {
        // Still loading
        return;
    }
    
    if (filteredOffers.length === 0) {
        grid.innerHTML = `
            <div style="grid-column: 1 / -1; display: flex; flex-direction: column; align-items: center; padding: 4rem; color: var(--text-secondary);">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" style="width: 64px; height: 64px; opacity: 0.5; margin-bottom: 1rem;">
                    <circle cx="12" cy="12" r="10" stroke-width="2"/>
                    <path d="M12 6v6l4 2" stroke-width="2"/>
                </svg>
                <p>No offers found matching your criteria</p>
            </div>
        `;
        return;
    }
    
    // Clear and render
    grid.innerHTML = '';
    
    filteredOffers.forEach(offer => {
        const card = createOfferCard(offer);
        grid.appendChild(card);
    });
}

// Create Offer Card Element
function createOfferCard(offer) {
    const card = document.createElement('div');
    card.className = 'offer-card';
    if (selectedOffer && selectedOffer.offer_id === offer.offer_id) {
        card.classList.add('selected');
    }
    
    // Calculate if we have market data
    const hasMarketData = offer.market_price > 0;
    const profitBadge = hasMarketData && offer.estimated_profit > 0 
        ? `<div class="profit-badge">+${formatISK(offer.estimated_profit)}</div>`
        : hasMarketData && offer.estimated_profit < 0 
        ? `<div class="profit-badge negative">${formatISK(offer.estimated_profit)}</div>`
        : '';
    
    // Build required items display
    let requiredItemsHTML = '';
    if (offer.required_items && offer.required_items.length > 0) {
        requiredItemsHTML = `
            <div class="cost-item">
                <span class="cost-label">Required Items</span>
                <span class="cost-value" style="color: var(--eve-warning);">${offer.required_items.length} items</span>
            </div>
        `;
    }
    
    card.innerHTML = `
        ${profitBadge}
        <div class="offer-image">
            <img src="${IMAGE_BASE}/types/${offer.type_id}/icon?size=128" 
                 alt="${offer.type_info.name}"
                 onerror="this.src='data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%22128%22 height=%22128%22><rect fill=%22%230f1419%22 width=%22128%22 height=%22128%22/></svg>'">
        </div>
        <div class="offer-content">
            <h3 class="offer-name">${offer.type_info.name}</h3>
            <span class="offer-type">${offer.type_info.group_name || 'Item'}</span>
            
            <div class="offer-costs">
                <div class="cost-item">
                    <span class="cost-label">LP Cost</span>
                    <span class="cost-value lp">${formatNumber(offer.lp_cost)} LP</span>
                </div>
                ${offer.isk_cost > 0 ? `
                <div class="cost-item">
                    <span class="cost-label">ISK Cost</span>
                    <span class="cost-value isk">${formatISK(offer.isk_cost)}</span>
                </div>
                ` : ''}
                ${requiredItemsHTML}
                <div class="cost-item">
                    <span class="cost-label">You Receive</span>
                    <span class="cost-value" style="color: var(--eve-success);">${formatNumber(offer.quantity)}x</span>
                </div>
                ${hasMarketData && offer.isk_per_lp !== 0 ? `
                <div class="cost-item">
                    <span class="cost-label">ISK/LP</span>
                    <span class="cost-value ${offer.isk_per_lp > 0 ? 'lp' : 'isk'}">${formatNumber(offer.isk_per_lp)}</span>
                </div>
                ` : ''}
            </div>
        </div>
    `;
    
    card.addEventListener('click', () => selectOffer(offer));
    
    return card;
}

// Select Offer
async function selectOffer(offer) {
    selectedOffer = offer;
    selectedQuantity = 1;
    
    // Update UI selection
    document.querySelectorAll('.offer-card').forEach(card => {
        card.classList.remove('selected');
    });
    event.currentTarget.classList.add('selected');
    
    // Update calculator panel
    updateCalculatorPanel();
    
    // Load market data
    await loadMarketData(offer.type_id);
    
    // Show market section
    document.querySelector('.market-placeholder').style.display = 'none';
    document.getElementById('market-data-view').style.display = 'block';
}

// Update Calculator Panel
async function updateCalculatorPanel() {
    if (!selectedOffer) return;
    
    // Update item preview
    document.getElementById('calc-item-image').src = `${IMAGE_BASE}/types/${selectedOffer.type_id}/icon?size=64`;
    document.getElementById('calc-item-name').textContent = selectedOffer.type_info.name;
    document.getElementById('calc-item-type').textContent = selectedOffer.type_info.group_name || 'Item';
    
    // Reset quantity input
    document.getElementById('quantity-input').value = selectedQuantity;
    
    // CRITICAL LOGIC CHANGE:
    // selectedQuantity = TOTAL ITEMS user wants
    // We calculate how many PACKAGES needed
    
    const totalItemsWanted = selectedQuantity;
    const itemsPerPackage = selectedOffer.quantity;
    
    // Calculate packages needed (round up)
    const packagesNeeded = Math.ceil(totalItemsWanted / itemsPerPackage);
    const actualItemsReceived = packagesNeeded * itemsPerPackage;
    
    // LP and ISK costs are PER PACKAGE
    const totalLP = selectedOffer.lp_cost * packagesNeeded;
    const totalISKFromStore = selectedOffer.isk_cost * packagesNeeded;
    
    document.getElementById('total-lp').textContent = formatNumber(totalLP);
    document.getElementById('total-isk').textContent = formatISK(totalISKFromStore);
    
    // Show package calculation summary first
    const requiredItemsContainer = document.getElementById('required-items');
    requiredItemsContainer.innerHTML = '';
    
    // Add packages needed info
    const packagesInfo = document.createElement('div');
    packagesInfo.className = 'requirement-card';
    packagesInfo.style.cssText = 'background: rgba(0, 217, 255, 0.1); border-color: var(--eve-primary); margin-bottom: 1rem;';
    packagesInfo.innerHTML = `
        <div class="req-icon" style="background: linear-gradient(135deg, var(--eve-primary), var(--eve-accent)); color: var(--bg-darker); font-size: 0.85rem;">PKG</div>
        <div class="req-info">
            <span class="req-label">Packages Required</span>
            <span class="req-value" style="color: var(--eve-primary);">${formatNumber(packagesNeeded)} packages</span>
            <span style="font-size: 0.7rem; color: var(--text-muted); display: block; margin-top: 0.25rem;">
                ${formatNumber(totalItemsWanted)} items wanted ÷ ${itemsPerPackage} per package = ${packagesNeeded} packages
            </span>
        </div>
    `;
    requiredItemsContainer.appendChild(packagesInfo);
    
    let totalRequiredItemsCost = 0;
    let requiredItemsDetails = [];
    
    // Calculate required items to trade
    if (selectedOffer.required_items && selectedOffer.required_items.length > 0) {
        const reqTitle = document.createElement('h5');
        reqTitle.style.cssText = 'font-size: 0.85rem; color: var(--text-secondary); margin: 1rem 0 0.5rem 0; text-transform: uppercase;';
        reqTitle.textContent = 'Required Items to Trade';
        requiredItemsContainer.appendChild(reqTitle);
        
        for (const reqItem of selectedOffer.required_items) {
            const typeInfo = await getTypeInfo(reqItem.type_id);
            const qtyPerPackage = reqItem.quantity;
            const totalQtyNeeded = qtyPerPackage * packagesNeeded;
            
            // Get market price for required item
            let reqItemPricePerUnit = 0;
            let lowestSellOrder = null;
            
            try {
                const reqOrders = await fetchESI(`/markets/${currentRegion}/orders/?type_id=${reqItem.type_id}&order_type=sell`);
                if (reqOrders.length > 0) {
                    const sortedOrders = reqOrders.sort((a, b) => a.price - b.price);
                    lowestSellOrder = sortedOrders[0];
                    reqItemPricePerUnit = lowestSellOrder.price;
                }
            } catch (e) {
                console.warn(`Could not fetch price for required item ${reqItem.type_id}`);
            }
            
            const totalCostThisItem = reqItemPricePerUnit * totalQtyNeeded;
            totalRequiredItemsCost += totalCostThisItem;
            
            // Store details for use in market analysis
            requiredItemsDetails.push({
                type_id: reqItem.type_id,
                name: typeInfo.name,
                qty_needed: totalQtyNeeded,
                price_per_unit: reqItemPricePerUnit,
                total_cost: totalCostThisItem,
                volume_available: lowestSellOrder ? lowestSellOrder.volume_remain : 0,
                location_id: lowestSellOrder ? lowestSellOrder.location_id : null
            });
            
            const itemDiv = document.createElement('div');
            itemDiv.className = 'required-item';
            itemDiv.style.cursor = 'pointer';
            itemDiv.title = 'Click to view market orders';
            itemDiv.onclick = () => viewRequiredItemMarket(reqItem.type_id);
            
            itemDiv.innerHTML = `
                <img src="${IMAGE_BASE}/types/${reqItem.type_id}/icon?size=40" alt="${typeInfo.name}">
                <div class="required-item-info">
                    <span class="required-item-name">${typeInfo.name}</span>
                    <span class="required-item-qty">${formatNumber(totalQtyNeeded)}x needed (${qtyPerPackage} per package)</span>
                    ${reqItemPricePerUnit > 0 ? `
                        <span class="required-item-price" style="font-size: 0.7rem; color: var(--text-muted);">
                            <strong>${formatISK(reqItemPricePerUnit)}</strong> each × ${formatNumber(totalQtyNeeded)} = <strong style="color: var(--eve-warning);">${formatISK(totalCostThisItem)}</strong>
                        </span>
                        ${lowestSellOrder ? `
                            <span class="required-item-price" style="font-size: 0.65rem; color: var(--eve-success);">
                                ✓ ${formatNumber(lowestSellOrder.volume_remain)} available at lowest price
                            </span>
                        ` : ''}
                    ` : '<span class="required-item-price" style="font-size: 0.7rem; color: var(--eve-warning);">⚠ Price unavailable</span>'}
                </div>
            `;
            requiredItemsContainer.appendChild(itemDiv);
        }
        
        // Add total required items cost summary
        if (totalRequiredItemsCost > 0) {
            const reqCostSummary = document.createElement('div');
            reqCostSummary.className = 'requirement-card';
            reqCostSummary.style.cssText = 'background: rgba(255, 170, 0, 0.1); border-color: var(--eve-warning); margin-top: 0.5rem;';
            reqCostSummary.innerHTML = `
                <div class="req-icon" style="background: linear-gradient(135deg, var(--eve-warning), #cc8800); color: var(--bg-darker);">Σ</div>
                <div class="req-info">
                    <span class="req-label">Total Required Items Cost</span>
                    <span class="req-value" style="color: var(--eve-warning);">${formatISK(totalRequiredItemsCost)}</span>
                </div>
            `;
            requiredItemsContainer.appendChild(reqCostSummary);
        }
    }
    
    // Store required items details for market analysis
    selectedOffer.requiredItemsDetails = requiredItemsDetails;
    
    // Add total investment summary
    const investmentSummary = document.createElement('div');
    investmentSummary.className = 'requirement-card';
    investmentSummary.style.cssText = 'background: linear-gradient(135deg, rgba(255, 51, 102, 0.1), rgba(255, 0, 68, 0.1)); border-color: var(--eve-danger); margin-top: 1rem;';
    
    const totalInvestment = totalISKFromStore + totalRequiredItemsCost;
    
    investmentSummary.innerHTML = `
        <div class="req-icon" style="background: linear-gradient(135deg, var(--eve-danger), #cc0044); color: white; font-size: 1rem;">₡</div>
        <div class="req-info">
            <span class="req-label">Total Investment Required</span>
            <span class="req-value" style="color: var(--eve-danger); font-size: 1.2rem;">${formatISK(totalInvestment)}</span>
            <span style="font-size: 0.7rem; color: var(--text-muted); display: block; margin-top: 0.25rem;">
                ${formatISK(totalISKFromStore)} (LP Store ISK) + ${formatISK(totalRequiredItemsCost)} (Market Items)
            </span>
            <span style="font-size: 0.7rem; color: var(--text-muted); display: block; margin-top: 0.15rem;">
                Using ${formatNumber(totalLP)} LP
            </span>
        </div>
    `;
    requiredItemsContainer.appendChild(investmentSummary);
    
    // Add items received summary
    const receiveSummary = document.createElement('div');
    receiveSummary.className = 'requirement-card';
    receiveSummary.style.cssText = 'background: linear-gradient(135deg, rgba(0, 255, 136, 0.1), rgba(0, 217, 255, 0.1)); border-color: var(--eve-success); margin-top: 0.5rem;';
    receiveSummary.innerHTML = `
        <div class="req-icon" style="background: linear-gradient(135deg, var(--eve-success), #00cc77); color: var(--bg-darker);">+</div>
        <div class="req-info">
            <span class="req-label">Total Items You'll Receive</span>
            <span class="req-value" style="color: var(--eve-success); font-size: 1.2rem;">${formatNumber(actualItemsReceived)}x</span>
            <span style="font-size: 0.7rem; color: var(--text-muted); display: block; margin-top: 0.25rem;">
                ${selectedOffer.type_info.name}
            </span>
            ${actualItemsReceived > totalItemsWanted ? `
                <span style="font-size: 0.65rem; color: var(--eve-warning); display: block; margin-top: 0.15rem;">
                    ⚠ You'll get ${formatNumber(actualItemsReceived - totalItemsWanted)} extra items (packages are sold in sets of ${itemsPerPackage})
                </span>
            ` : ''}
        </div>
    `;
    requiredItemsContainer.appendChild(receiveSummary);
    
    // Store calculation details for market analysis
    selectedOffer.calculationDetails = {
        totalItemsWanted,
        packagesNeeded,
        actualItemsReceived,
        totalLP,
        totalISKFromStore,
        totalRequiredItemsCost,
        totalInvestment
    };
    
    // Update market analysis with correct calculations
    await updateMarketAnalysis();
}

// View required item market data
async function viewRequiredItemMarket(typeId) {
    try {
        await loadMarketData(typeId);
        // Scroll to market section
        document.getElementById('market-section').scrollIntoView({ behavior: 'smooth' });
    } catch (error) {
        console.error('Error viewing required item market:', error);
    }
}

// Update Market Analysis
async function updateMarketAnalysis() {
    if (!selectedOffer || !selectedOffer.calculationDetails) return;
    
    const calc = selectedOffer.calculationDetails;
    
    const sellPrice = marketOrders.sell.length > 0 ? Math.min(...marketOrders.sell.map(o => o.price)) : 0;
    const buyPrice = marketOrders.buy.length > 0 ? Math.max(...marketOrders.buy.map(o => o.price)) : 0;
    
    document.getElementById('sell-price').textContent = sellPrice > 0 ? `${formatISK(sellPrice)} per unit` : 'No data';
    document.getElementById('buy-price').textContent = buyPrice > 0 ? `${formatISK(buyPrice)} per unit` : 'No data';
    
    // Calculate revenue from selling all items received
    const totalRevenue = sellPrice * calc.actualItemsReceived;
    
    // Total cost = ISK to LP Store + Required Items
    const totalCost = calc.totalInvestment;
    
    // Net profit
    const netProfit = totalRevenue - totalCost;
    
    // ISK per LP efficiency
    const iskPerLP = calc.totalLP > 0 ? netProfit / calc.totalLP : 0;
    
    document.getElementById('total-revenue').textContent = formatISK(totalRevenue);
    document.getElementById('total-cost').textContent = formatISK(totalCost);
    document.getElementById('profit-value').textContent = formatISK(netProfit);
    document.getElementById('isk-per-lp').textContent = formatNumber(iskPerLP);
    
    // Update profit card styling
    const profitCard = document.querySelector('.profit-card');
    if (netProfit >= 0) {
        profitCard.classList.remove('negative');
    } else {
        profitCard.classList.add('negative');
    }
    
    // Add extremely detailed breakdown
    const breakdownDiv = document.getElementById('profit-breakdown');
    if (breakdownDiv) {
        let requiredItemsBreakdown = '';
        if (selectedOffer.requiredItemsDetails && selectedOffer.requiredItemsDetails.length > 0) {
            requiredItemsBreakdown = `
                <div style="padding-left: 0.5rem; margin-top: 0.25rem;">
                    ${selectedOffer.requiredItemsDetails.map(item => `
                        <div style="font-size: 0.65rem; color: var(--text-muted);">
                            • ${item.name}: ${formatNumber(item.qty_needed)}x @ ${formatISK(item.price_per_unit)} = ${formatISK(item.total_cost)}
                            ${item.volume_available > 0 ? `<span style="color: var(--eve-success);"> (${formatNumber(item.volume_available)} available)</span>` : ''}
                        </div>
                    `).join('')}
                </div>
            `;
        }
        
        breakdownDiv.innerHTML = `
            <div style="font-size: 0.7rem; color: var(--text-muted); margin-top: 0.75rem; line-height: 1.8; padding: 0.75rem; background: var(--bg-darker); border-radius: 6px;">
                <div style="margin-bottom: 0.75rem;">
                    <div style="color: var(--eve-primary); font-weight: 600; margin-bottom: 0.5rem;">📦 PACKAGES & ITEMS:</div>
                    <div style="padding-left: 0.5rem;">
                        <div>You want: <strong>${formatNumber(calc.totalItemsWanted)}</strong> items total</div>
                        <div>Each package gives: <strong>${selectedOffer.quantity}</strong> items</div>
                        <div>Packages needed: <strong>${formatNumber(calc.packagesNeeded)}</strong> packages</div>
                        <div>You'll receive: <strong style="color: var(--eve-success);">${formatNumber(calc.actualItemsReceived)}</strong> items</div>
                    </div>
                </div>
                
                <div style="margin-bottom: 0.75rem;">
                    <div style="color: var(--eve-success); font-weight: 600; margin-bottom: 0.5rem;">💰 REVENUE (Selling):</div>
                    <div style="padding-left: 0.5rem;">
                        <div>${formatNumber(calc.actualItemsReceived)} items × ${formatISK(sellPrice)}/unit</div>
                        <div style="font-size: 0.8rem;"><strong style="color: var(--eve-success);">= ${formatISK(totalRevenue)}</strong></div>
                    </div>
                </div>
                
                <div style="margin-bottom: 0.75rem;">
                    <div style="color: var(--eve-danger); font-weight: 600; margin-bottom: 0.5rem;">💸 INVESTMENT (Buying):</div>
                    <div style="padding-left: 0.5rem;">
                        <div><strong>LP Store ISK:</strong></div>
                        <div style="padding-left: 0.5rem; font-size: 0.65rem;">
                            ${formatNumber(calc.packagesNeeded)} packages × ${formatISK(selectedOffer.isk_cost)}/pkg = ${formatISK(calc.totalISKFromStore)}
                        </div>
                        ${calc.totalRequiredItemsCost > 0 ? `
                            <div style="margin-top: 0.25rem;"><strong>Required Items:</strong></div>
                            ${requiredItemsBreakdown}
                            <div style="margin-top: 0.25rem; padding-left: 0.5rem;">
                                <strong>Subtotal: ${formatISK(calc.totalRequiredItemsCost)}</strong>
                            </div>
                        ` : ''}
                        <div style="margin-top: 0.5rem; font-size: 0.8rem;">
                            <strong style="color: var(--eve-danger);">Total Investment: ${formatISK(totalCost)}</strong>
                        </div>
                    </div>
                </div>
                
                <div style="padding-top: 0.75rem; border-top: 2px solid var(--border-color);">
                    <div style="font-size: 0.85rem; margin-bottom: 0.5rem;">
                        <strong style="color: ${netProfit >= 0 ? 'var(--eve-success)' : 'var(--eve-danger)'};">
                            ${netProfit >= 0 ? '✓' : '✗'} NET PROFIT: ${formatISK(netProfit)}
                        </strong>
                    </div>
                    <div style="font-size: 0.7rem;">
                        <div>LP Used: <strong>${formatNumber(calc.totalLP)}</strong> LP</div>
                        <div>Efficiency: <strong style="color: ${iskPerLP >= 0 ? 'var(--eve-success)' : 'var(--eve-danger)'};">${formatNumber(iskPerLP)}</strong> ISK per LP</div>
                    </div>
                </div>
            </div>
        `;
    }
}

// Load Market Data
async function loadMarketData(typeId) {
    try {
        // Get type info
        const typeInfo = await getTypeInfo(typeId);
        
        // Update market header
        document.getElementById('market-item-image').src = `${IMAGE_BASE}/types/${typeId}/icon?size=48`;
        document.getElementById('market-item-name').textContent = typeInfo.name;
        document.getElementById('market-item-type').textContent = typeInfo.group_name || 'Item';
        
        // Fetch market orders
        const [sellOrders, buyOrders] = await Promise.all([
            fetchESI(`/markets/${currentRegion}/orders/?type_id=${typeId}&order_type=sell`),
            fetchESI(`/markets/${currentRegion}/orders/?type_id=${typeId}&order_type=buy`)
        ]);
        
        marketOrders.sell = sellOrders.sort((a, b) => a.price - b.price);
        marketOrders.buy = buyOrders.sort((a, b) => b.price - a.price);
        
        // Fetch price history
        marketHistory = await fetchESI(`/markets/${currentRegion}/history/?type_id=${typeId}`);
        
        // Render market data
        renderMarketOrders('sell');
        renderMarketOrders('buy');
        renderPriceHistory();
        
        // Update market analysis
        updateMarketAnalysis();
        
    } catch (error) {
        console.error('Error loading market data:', error);
    }
}

// Render Market Orders
async function renderMarketOrders(type) {
    const tbody = document.getElementById(`${type}-orders-body`);
    tbody.innerHTML = '';
    
    const orders = type === 'sell' ? marketOrders.sell.slice(0, 20) : marketOrders.buy.slice(0, 20);
    
    if (orders.length === 0) {
        tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: var(--text-muted);">No orders available</td></tr>';
        return;
    }
    
    for (const order of orders) {
        const locationName = await getLocationName(order.location_id);
        
        const row = document.createElement('tr');
        row.innerHTML = `
            <td class="price-cell">${formatISK(order.price)}</td>
            <td class="volume-cell">${formatNumber(order.volume_remain)}</td>
            <td class="location-cell">${locationName}</td>
            <td><span class="jumps-badge">${order.range || 'Station'}</span></td>
        `;
        tbody.appendChild(row);
    }
}

// Render Price History
function renderPriceHistory() {
    if (marketHistory.length === 0) {
        document.getElementById('avg-price-7d').textContent = 'No data';
        document.getElementById('avg-volume-7d').textContent = 'No data';
        document.getElementById('highest-price').textContent = 'No data';
        document.getElementById('lowest-price').textContent = 'No data';
        return;
    }
    
    // Get last 7 days
    const last7Days = marketHistory.slice(-7);
    
    const avgPrice = last7Days.reduce((sum, day) => sum + day.average, 0) / last7Days.length;
    const avgVolume = last7Days.reduce((sum, day) => sum + day.volume, 0) / last7Days.length;
    const highest = Math.max(...marketHistory.map(d => d.highest));
    const lowest = Math.min(...marketHistory.map(d => d.lowest));
    
    document.getElementById('avg-price-7d').textContent = formatISK(avgPrice);
    document.getElementById('avg-volume-7d').textContent = formatNumber(Math.round(avgVolume));
    document.getElementById('highest-price').textContent = formatISK(highest);
    document.getElementById('lowest-price').textContent = formatISK(lowest);
}

// Event Handlers
function handleSearch(e) {
    const query = e.target.value.toLowerCase();
    
    if (query === '') {
        filteredOffers = [...lpOffers];
    } else {
        filteredOffers = lpOffers.filter(offer => 
            offer.type_info.name.toLowerCase().includes(query)
        );
    }
    
    renderOffers();
}

function handleSort(e) {
    const sortBy = e.target.value;
    
    switch (sortBy) {
        case 'lp-asc':
            filteredOffers.sort((a, b) => a.lp_cost - b.lp_cost);
            break;
        case 'lp-desc':
            filteredOffers.sort((a, b) => b.lp_cost - a.lp_cost);
            break;
        case 'isk-asc':
            filteredOffers.sort((a, b) => a.isk_cost - b.isk_cost);
            break;
        case 'isk-desc':
            filteredOffers.sort((a, b) => b.isk_cost - a.isk_cost);
            break;
        case 'profit-desc':
            filteredOffers.sort((a, b) => b.isk_per_lp - a.isk_per_lp);
            break;
    }
    
    renderOffers();
}

async function handleRegionChange(e) {
    currentRegion = parseInt(e.target.value);
    
    // Reload LP store with new region prices
    await loadLPStore();
    
    // Reload market data if item is selected
    if (selectedOffer) {
        await loadMarketData(selectedOffer.type_id);
    }
}

function handleQuantityButton(e) {
    const action = e.target.dataset.action;
    const input = document.getElementById('quantity-input');
    let value = parseInt(input.value) || 1;
    
    if (action === 'add') {
        value++;
    } else if (action === 'subtract' && value > 1) {
        value--;
    }
    
    input.value = value;
    selectedQuantity = value;
    updateCalculatorPanel();
}

function handleQuantityInput(e) {
    let value = parseInt(e.target.value) || 1;
    if (value < 1) value = 1;
    
    selectedQuantity = value;
    updateCalculatorPanel();
}

function handleQuickQuantity(e) {
    const qty = parseInt(e.target.dataset.qty);
    document.getElementById('quantity-input').value = qty;
    selectedQuantity = qty;
    updateCalculatorPanel();
}

function handleTabSwitch(e) {
    const targetTab = e.target.dataset.tab;
    
    // Update tab buttons
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.classList.remove('active');
    });
    e.target.classList.add('active');
    
    // Update tab content
    document.querySelectorAll('.tab-content').forEach(content => {
        content.classList.remove('active');
    });
    document.getElementById(targetTab).classList.add('active');
}

// Handle Market Mode Switch
function handleModeSwitch(e) {
    const mode = e.target.dataset.mode;
    
    // Update mode buttons
    document.querySelectorAll('.mode-tab-btn').forEach(btn => {
        btn.classList.remove('active');
    });
    e.target.classList.add('active');
    
    // Update mode content
    document.querySelectorAll('.market-mode-content').forEach(content => {
        content.classList.remove('active');
    });
    
    if (mode === 'lp-item') {
        document.getElementById('lp-item-mode').classList.add('active');
    } else if (mode === 'general-search') {
        document.getElementById('general-search-mode').classList.add('active');
    }
}

// Handle General Market Search
async function handleMarketSearch() {
    const searchInput = document.getElementById('market-search-input');
    const query = searchInput.value.trim();
    
    if (query.length < 2) {
        alert('Please enter at least 2 characters to search');
        return;
    }
    
    const resultsContainer = document.getElementById('search-results');
    resultsContainer.innerHTML = `
        <div class="search-placeholder">
            <div class="loading-spinner"></div>
            <p>Searching for "${query}"...</p>
        </div>
    `;
    
    try {
        // Search for items using universe search
        const searchResults = await fetchESI(`/search/?categories=inventory_type&search=${encodeURIComponent(query)}&strict=false`);
        
        if (!searchResults.inventory_type || searchResults.inventory_type.length === 0) {
            resultsContainer.innerHTML = `
                <div class="search-placeholder">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" style="width: 64px; height: 64px; opacity: 0.3; margin-bottom: 1rem; stroke: var(--eve-warning);">
                        <circle cx="12" cy="12" r="10" stroke-width="2"/>
                        <path d="M12 8v4M12 16h.01" stroke-width="2"/>
                    </svg>
                    <p>No items found for "${query}"</p>
                    <p style="font-size: 0.85rem; color: var(--text-muted); margin-top: 0.5rem;">Try a different search term</p>
                </div>
            `;
            return;
        }
        
        // Get details for first 20 results
        const typeIds = searchResults.inventory_type.slice(0, 20);
        const itemDetails = await Promise.all(
            typeIds.map(async (typeId) => {
                try {
                    const typeInfo = await getTypeInfo(typeId);
                    return { type_id: typeId, ...typeInfo };
                } catch (e) {
                    return null;
                }
            })
        );
        
        const validItems = itemDetails.filter(item => item !== null);
        
        // Render results
        resultsContainer.innerHTML = `
            <div class="search-results-grid">
                ${validItems.map(item => `
                    <div class="search-result-item" onclick="viewMarketDataForItem(${item.type_id})">
                        <img src="${IMAGE_BASE}/types/${item.type_id}/icon?size=48" alt="${item.name}">
                        <div class="search-result-info">
                            <span class="search-result-name">${item.name}</span>
                            <span class="search-result-type">${item.group_name || 'Item'}</span>
                        </div>
                    </div>
                `).join('')}
            </div>
            ${validItems.length >= 20 ? '<p style="text-align: center; color: var(--text-muted); margin-top: 1rem; font-size: 0.85rem;">Showing first 20 results</p>' : ''}
        `;
        
    } catch (error) {
        console.error('Search error:', error);
        resultsContainer.innerHTML = `
            <div class="search-placeholder">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" style="width: 64px; height: 64px; opacity: 0.3; margin-bottom: 1rem; stroke: var(--eve-danger);">
                    <circle cx="12" cy="12" r="10" stroke-width="2"/>
                    <path d="M12 8v4M12 16h.01" stroke-width="2"/>
                </svg>
                <p style="color: var(--eve-danger);">Error searching items</p>
                <p style="font-size: 0.85rem; color: var(--text-muted); margin-top: 0.5rem;">${error.message}</p>
            </div>
        `;
    }
}

// View market data for a searched item
async function viewMarketDataForItem(typeId) {
    try {
        // Switch to LP item mode to show the data
        document.querySelectorAll('.mode-tab-btn').forEach(btn => {
            btn.classList.remove('active');
        });
        document.querySelector('[data-mode="lp-item"]').classList.add('active');
        
        document.querySelectorAll('.market-mode-content').forEach(content => {
            content.classList.remove('active');
        });
        document.getElementById('lp-item-mode').classList.add('active');
        
        // Load market data for this type
        await loadMarketData(typeId);
        
    } catch (error) {
        console.error('Error viewing market data:', error);
        alert('Failed to load market data for this item');
    }
}

// API Helper Functions
async function fetchESI(endpoint) {
    const url = `${ESI_BASE}${endpoint}`;
    const response = await fetch(url);
    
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
        
        // Get group name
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
        // Try as station
        const stationInfo = await fetchESI(`/universe/stations/${locationId}/`);
        locationCache[locationId] = stationInfo.name;
        return stationInfo.name;
    } catch (e) {
        try {
            // Try as structure
            const structureInfo = await fetchESI(`/universe/structures/${locationId}/`);
            locationCache[locationId] = structureInfo.name;
            return structureInfo.name;
        } catch (e2) {
            locationCache[locationId] = `Location ${locationId}`;
            return `Location ${locationId}`;
        }
    }
}

// Formatting Functions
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

// Error Display
function showError(message) {
    const grid = document.getElementById('offers-grid');
    grid.innerHTML = `
        <div class="loading-state">
            <svg class="placeholder-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" style="stroke: var(--eve-danger);">
                <circle cx="12" cy="12" r="10" stroke-width="2"/>
                <path d="M12 8v4M12 16h.01" stroke-width="2"/>
            </svg>
            <p style="color: var(--eve-danger);">${message}</p>
        </div>
    `;
}

console.log('EVE LP Calculator script loaded');

