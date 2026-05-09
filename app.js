const STATE = {
    clients: JSON.parse(localStorage.getItem('potato_clients')) || [],
    transactions: JSON.parse(localStorage.getItem('potato_transactions')) || [],
    dailyCosts: JSON.parse(localStorage.getItem('potato_daily_costs')) || {}
};

// Utils
const saveData = () => {
    localStorage.setItem('potato_clients', JSON.stringify(STATE.clients));
    localStorage.setItem('potato_transactions', JSON.stringify(STATE.transactions));
    localStorage.setItem('potato_daily_costs', JSON.stringify(STATE.dailyCosts));
    updateDashboard();
    // Refresh current view if needed
    if (document.getElementById('clients').classList.contains('active')) renderClients();

    // Attempt silent cloud sync if configured
    syncToCloud(true);
};

const formatCurrency = (amount) => {
    return new Intl.NumberFormat('es-AR', {
        style: 'currency',
        currency: 'ARS',
        minimumFractionDigits: 0,
        maximumFractionDigits: 0
    }).format(amount);
};

const getLocalDateString = (date = new Date()) => {
    const d = new Date(date);
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().split('T')[0];
};

const formatDate = (dateString, includeTime = true) => {
    const opts = { year: 'numeric', month: 'numeric', day: 'numeric' };
    if (includeTime) { opts.hour = '2-digit'; opts.minute = '2-digit'; }
    return new Date(dateString).toLocaleDateString('es-AR', opts);
};

const getClientBalance = (clientId) => {
    const clientTransactions = STATE.transactions.filter(t => t.clientId === clientId);
    const totalSales = clientTransactions
        .filter(t => t.type === 'sale')
        .reduce((sum, t) => sum + (t.total || 0), 0);
    const totalPayments = clientTransactions
        .filter(t => t.type === 'payment')
        .reduce((sum, t) => sum + (t.amount || 0), 0);
    return totalSales - totalPayments;
};

const getSupplierBalance = (supplierId) => 0;


// DOM Elements & Navigation
const views = document.querySelectorAll('.view');
const navBtns = document.querySelectorAll('.nav-btn');

// Common Navigation Function
function switchView(viewId) {
    // Buttons
    navBtns.forEach(b => {
        b.classList.remove('active');
        if (b.dataset.tab === viewId) b.classList.add('active');
    });

    // Views
    views.forEach(v => {
        v.classList.remove('active');
        if (v.id === viewId) v.classList.add('active');
    });

    // Hooks
    if (viewId === 'dashboard') {
        updateDashboard();
        checkAutoCloudSync();
    }
    if (viewId === 'clients') renderClients();
    if (viewId === 'sales' || viewId === 'payments') updateSelectOptions();
    if (viewId === 'reports') initReportsView();
    if (viewId === 'sales') checkDailyCost();
}

const checkDailyCost = () => {
    const today = getLocalDateString();
    if (!STATE.dailyCosts[today]) {
        document.getElementById('costModal').style.display = 'flex';
    } else {
        // No auto-fill sale price anymore, user will do it manually per client
    }
};

document.getElementById('dailyCostForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const cost = parseFloat(document.getElementById('todayCostPrice').value);
    const today = getLocalDateString();
    STATE.dailyCosts[today] = cost;
    saveData();
    document.getElementById('costModal').style.display = 'none';
});

// Nav Listeners
navBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        switchView(btn.dataset.tab);
    });
});

// Explicit back button
function showClients() {
    switchView('clients');
}
window.showClients = showClients; // Expose to global

// Dashboard Logic
const updateDashboard = () => {
    document.getElementById('currentDate').textContent = new Date().toLocaleDateString('es-CL', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

    // Show Today's Purchase Cost in Dashboard Badge
    const today = getLocalDateString();
    const todayCost = STATE.dailyCosts[today];
    const costBadge = document.getElementById('todayCostBadge');

    if (todayCost) {
        costBadge.style.display = 'inline-flex';
        costBadge.onclick = () => {
            document.getElementById('todayCostPrice').value = todayCost;
            document.getElementById('costModal').style.display = 'flex';
        };
        document.getElementById('todayCostDisplay').textContent = formatCurrency(todayCost);
    } else {
        costBadge.style.display = 'none';
    }

    // Stats
    const totalBags = STATE.transactions
        .filter(t => t.type === 'sale')
        .reduce((sum, t) => sum + (t.bags || 0), 0);

    let totalReceivable = 0;
    let totalCollected = 0;
    STATE.transactions.forEach(t => {
        if (t.type === 'sale') totalReceivable += (t.total || 0);
        if (t.type === 'payment') totalCollected += (t.amount || 0);
    });

    const currentBalance = totalReceivable - totalCollected;

    document.getElementById('totalVolume').textContent = totalBags;
    document.getElementById('totalReceivable').textContent = formatCurrency(currentBalance);
    document.getElementById('totalPayments').textContent = formatCurrency(totalCollected);

    // Activity Feed
    const list = document.getElementById('activityList');
    list.innerHTML = '';
    const recentActivity = [...STATE.transactions].sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 5);

    if (recentActivity.length === 0) {
        list.innerHTML = '<li class="empty-state">No hay actividad reciente.</li>';
    } else {
        recentActivity.forEach(t => {
            const client = STATE.clients.find(c => c.id === t.clientId);
            const li = document.createElement('li');
            li.className = 'activity-item';

            // Unicode emojis: Potato 🥔, Money/Bags 💰, Truck 🚛, Expense ⛽
            let icon = '❓';
            let title = 'Movimiento';
            let desc = '';
            let amount = 0;

            if (t.type === 'sale') {
                const client = STATE.clients.find(c => c.id === t.clientId);
                icon = '🥔';
                title = 'Entrega Mercadería';
                desc = `${t.bags} Bolsas a ${client ? client.name : '?'}`;
                amount = t.total;
            } else if (t.type === 'payment') {
                const client = STATE.clients.find(c => c.id === t.clientId);
                icon = '💰';
                title = 'Cobro Recibido';
                desc = `De ${client ? client.name : '?'}`;
                amount = t.amount;
            }

            li.innerHTML = `
                <div style="display:flex; align-items:center; gap:1rem;">
                    <span style="font-size:1.5rem;">${icon}</span>
                    <div class="activity-info">
                        <h4>${title}</h4>
                        <p>${desc} • ${formatDate(t.date)}</p>
                    </div>
                </div>
                <div class="activity-amount ${(t.type === 'payment' || t.type === 'purchase') ? 'positive' : 'negative'}">
                    ${formatCurrency(amount)}
                </div>
            `;
            list.appendChild(li);
        });
    }
};

// Client Management
// Client Management
const clientModal = document.getElementById('clientModal');
const addClientBtn = document.getElementById('addClientBtn');
const closeModal = document.getElementById('closeClientModal');
const clientForm = document.getElementById('clientForm');

// Edit Client State
const clientIdEditInput = document.getElementById('clientIdEdit');
const clientModalTitle = document.getElementById('clientModalTitle');

const openClientModal = (isEdit = false, client = null) => {
    clientModal.style.display = 'flex';
    if (isEdit && client) {
        clientModalTitle.textContent = 'Editar Cliente';
        clientIdEditInput.value = client.id;
        document.getElementById('clientName').value = client.name;
        document.getElementById('clientContact').value = client.contact;
    } else {
        clientModalTitle.textContent = 'Agregar Cliente';
        clientForm.reset();
        clientIdEditInput.value = '';
    }
};

addClientBtn.addEventListener('click', () => openClientModal(false));
closeModal.addEventListener('click', () => clientModal.style.display = 'none');
window.addEventListener('click', (e) => { if (e.target === clientModal) clientModal.style.display = 'none'; });

clientForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = document.getElementById('clientName').value;
    const contact = document.getElementById('clientContact').value;
    const editingId = clientIdEditInput.value;

    if (editingId) {
        // Edit Mode
        const index = STATE.clients.findIndex(c => c.id === editingId);
        if (index !== -1) {
            STATE.clients[index].name = name;
            STATE.clients[index].contact = contact;
        } else {
            console.error("No se encontró el cliente con ID:", editingId);
        }
    } else {
        // Create Mode
        const newEntry = {
            id: Date.now().toString(),
            name,
            contact,
            createdAt: new Date().toISOString()
        };
        STATE.clients.push(newEntry);
    }

    saveData();
    clientForm.reset();
    clientModal.style.display = 'none';
    renderClients();
    updateSelectOptions();
});

// Delete Client Logic
const deleteClient = (id) => {
    if (!confirm('¿Estás seguro de borrar este cliente y todo su historial? No se puede deshacer.')) return;

    // Remove client
    STATE.clients = STATE.clients.filter(c => c.id !== id);
    // Remove transactions
    STATE.transactions = STATE.transactions.filter(t => t.clientId !== id);

    saveData();
    renderClients();
    updateSelectOptions();
};
window.deleteClient = deleteClient;
window.editClientTrigger = (id) => {
    const entry = STATE.clients.find(c => c.id === id);
    if (!entry) return;

    openClientModal(true, entry);
};


// Search Logic
const searchInput = document.getElementById('searchInput');
searchInput.addEventListener('input', () => {
    renderClients(searchInput.value);
});

document.getElementById('triggerSearchBtn')?.addEventListener('click', () => {
    const container = document.getElementById('searchBarContainer');
    const input = document.getElementById('searchInput');
    if (container.style.display === 'none' || !container.style.display) {
        container.style.display = 'block';
        input.focus();
    } else {
        container.style.display = 'none';
        input.value = '';
        renderClients();
    }
});

const saleClientSearch = document.getElementById('saleClientSearch');
saleClientSearch?.addEventListener('input', () => {
    const term = saleClientSearch.value.toLowerCase();
    const select = document.getElementById('saleClientSelect');
    const options = select.options;
    for (let i = 1; i < options.length; i++) {
        const txt = options[i].text.toLowerCase();
        options[i].style.display = txt.includes(term) ? '' : 'none';
    }
});

const paymentClientSearch = document.getElementById('paymentClientSearch');
paymentClientSearch?.addEventListener('input', () => {
    const term = paymentClientSearch.value.toLowerCase();
    const select = document.getElementById('paymentClientSelect');
    const options = select.options;
    for (let i = 1; i < options.length; i++) {
        const txt = options[i].text.toLowerCase();
        options[i].style.display = txt.includes(term) ? '' : 'none';
    }
});

const renderClients = (filter = '') => {
    const list = document.getElementById('clientsList');
    list.innerHTML = '';

    const term = filter.toLowerCase();
    const filteredClients = STATE.clients.filter(c =>
        c.name.toLowerCase().includes(term) ||
        (c.contact && c.contact.includes(term))
    );

    filteredClients.forEach(client => {
        const balance = getClientBalance(client.id);
        const card = document.createElement('div');
        card.className = 'client-card';
        card.style.borderColor = balance > 0 ? '#f43f5e' : 'var(--accent)';

        // New Layout: Name - Phone - Debt
        card.innerHTML = `
            <div class="client-header" style="display:flex; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.5rem;">
                <span class="client-name" style="font-weight:700; font-size:1.1rem; margin-right:0.5rem;">${client.name}</span>
                <span style="font-size:0.9rem; color:var(--text-muted); flex:1; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                    ${client.contact ? '📞 ' + client.contact : ''}
                </span>
                <span class="client-debt ${balance <= 0 ? 'clean' : ''}" style="white-space:nowrap;">
                    ${balance > 0 ? formatCurrency(balance) : 'Al día'}
                </span>
            </div>
            
            <div class="client-actions" style="margin-top:0.8rem; display:flex; gap:0.4rem;">
                <button class="btn-small" onclick="showClientDetails('${client.id}')" style="flex:2; padding:0.4rem;">📜 Ver Cartola</button>
                <button class="btn-small btn-edit" onclick="window.editClientTrigger('${client.id}')" style="flex:1; padding:0.4rem;">✏️</button>
                <button class="btn-small btn-delete" onclick="window.deleteClient('${client.id}')" style="flex:1; padding:0.4rem;">🗑️</button>
            </div>
        `;
        list.appendChild(card);
    });

    if (filteredClients.length === 0) {
        list.innerHTML = '<div style="grid-column:1/-1; text-align:center; padding:2rem; color:var(--text-muted)">No se encontraron clientes.</div>';
    }
};

// Current Client being viewed (for download)
let currentDetailClientId = null;

document.getElementById('downloadClientBtn').addEventListener('click', () => {
    if (currentDetailClientId) downloadClientCartola(currentDetailClientId);
});

const downloadClientCartola = (clientId) => {
    const client = STATE.clients.find(c => c.id === clientId);
    if (!client) return;

    const history = STATE.transactions
        .filter(t => t.clientId === clientId)
        .sort((a, b) => new Date(a.date) - new Date(b.date));

    if (history.length === 0) return alert('No hay movimientos para descargar.');

    let csvContent = "Fecha;Movimiento;Bolsas;Debe ($);Haber ($);Saldo ($);Nota\n";
    let runningBalance = 0;

    history.forEach(t => {
        const isSale = t.type === 'sale';

        if (isSale) runningBalance += t.total;
        else runningBalance -= t.amount;

        const date = new Date(t.date).toLocaleDateString('es-CL');
        const movimiento = isSale ? 'Entrega Mercaderia' : 'Pago Recibido';
        const bolsas = isSale ? t.bags : '';
        const debe = isSale ? t.total : 0;
        const haber = !isSale ? t.amount : 0;
        const nota = (t.note || '').replace(/;/g, ' - ').replace(/\n/g, ' ');

        csvContent += `${date};${movimiento};${bolsas};${debe};${haber};${runningBalance};${nota}\n`;
    });

    const blob = new Blob(["\uFEFF" + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `CtaCte_${client.name.replace(/\s+/g, '_')}_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
};

// --- NEW FINANCIAL STATEMENT LOGIC (With Edit/Delete) ---
// Transaction Edit Modal
const transModal = document.getElementById('transactionModal');
const closeTransModal = document.getElementById('closeTransModal');
const transForm = document.getElementById('transactionEditForm');

closeTransModal.addEventListener('click', () => transModal.style.display = 'none');
window.addEventListener('click', (e) => { if (e.target === transModal) transModal.style.display = 'none'; });

// Delete Transaction
window.deleteTransaction = (id, clientId) => {
    if (!confirm('¿Borrar este movimiento?')) return;
    STATE.transactions = STATE.transactions.filter(t => t.id !== id);
    saveData();
    showClientDetails(clientId); // Refresh view
};

// Open Edit Transaction
window.editTransactionTrigger = (id) => {
    const t = STATE.transactions.find(tr => tr.id === id);
    if (!t) return;

    document.getElementById('editTransId').value = t.id;
    document.getElementById('editTransType').value = t.type;
    // Date format for input datetime-local: YYYY-MM-DDThh:mm
    document.getElementById('editTransDate').value = t.date.slice(0, 16);
    document.getElementById('editTransNote').value = t.note || '';

    const saleFields = document.getElementById('editSaleFields');
    const labelAmount = document.getElementById('editAmountLabel');

    if (t.type === 'sale') {
        saleFields.style.display = 'block';
        labelAmount.textContent = 'Total Venta ($)';
        document.getElementById('editTransBags').value = t.bags;
        document.getElementById('editTransPrice').value = t.price;
        document.getElementById('editTransCost').value = t.cost || '';
        document.getElementById('editTransTotal').value = t.total;

        // Auto-calc total on input
        document.getElementById('editTransBags').oninput = calcEditTotal;
        document.getElementById('editTransPrice').oninput = calcEditTotal;
    } else {
        saleFields.style.display = 'none';
        labelAmount.textContent = 'Monto Pago ($)';
        document.getElementById('editTransTotal').value = t.amount;
        document.getElementById('editTransBags').oninput = null;
        document.getElementById('editTransPrice').oninput = null;
    }

    transModal.style.display = 'flex';
};

const calcEditTotal = () => {
    const b = parseFloat(document.getElementById('editTransBags').value) || 0;
    const p = parseFloat(document.getElementById('editTransPrice').value) || 0;
    document.getElementById('editTransTotal').value = b * p;
};

// Save Transaction Edit
transForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const id = document.getElementById('editTransId').value;
    const type = document.getElementById('editTransType').value;
    const idx = STATE.transactions.findIndex(t => t.id === id);

    if (idx === -1) return;

    const t = STATE.transactions[idx];
    t.date = new Date(document.getElementById('editTransDate').value).toISOString();
    t.note = document.getElementById('editTransNote').value;

    if (type === 'sale') {
        t.bags = parseFloat(document.getElementById('editTransBags').value);
        t.price = parseFloat(document.getElementById('editTransPrice').value);
        t.cost = parseFloat(document.getElementById('editTransCost').value) || undefined;
        t.total = parseFloat(document.getElementById('editTransTotal').value);
    } else {
        t.amount = parseFloat(document.getElementById('editTransTotal').value);
    }

    STATE.transactions[idx] = t;
    saveData();
    transModal.style.display = 'none';
    showClientDetails(t.clientId); // Refresh
});


function showClientDetails(clientId) {
    const client = STATE.clients.find(c => c.id === clientId);
    if (!client) return;

    // Update global state for download button
    currentDetailClientId = clientId;

    // Switch view manually
    views.forEach(v => v.classList.remove('active'));
    document.getElementById('client-details').classList.add('active');
    document.getElementById('balanceLabel').textContent = 'Saldo Actual';

    // Set Header Info
    document.getElementById('detailClientName').textContent = client.name;
    const currentBalance = getClientBalance(clientId);
    document.getElementById('detailClientBalance').textContent = formatCurrency(currentBalance);
    document.getElementById('detailClientBalance').style.color = currentBalance > 0 ? '#f43f5e' : 'var(--accent)';

    // Build Table
    const tbody = document.getElementById('statementBody');
    tbody.innerHTML = '';

    // Get all transactions for this client, sorted by date ASCENDING for calculation
    const history = STATE.transactions
        .filter(t => t.clientId === clientId)
        .sort((a, b) => new Date(a.date) - new Date(b.date));

    let runningBalance = 0;

    if (history.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:2rem; color:var(--text-muted)">Sin movimientos registrados.</td></tr>';
        return;
    }

    history.forEach(t => {
        const isSale = t.type === 'sale';

        // Calculate running balance
        if (isSale) {
            runningBalance += t.total;
        } else {
            runningBalance -= t.amount;
        }

        const tr = document.createElement('tr');
        tr.style.borderBottom = '1px solid var(--border)';

        const dateCell = `<div style="font-weight:500;">${formatDate(t.date, false)}</div><div style="font-size:0.8rem; color:var(--text-muted)">${new Date(t.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>`;

        const notes = t.note ? `<div style="font-size:0.8rem; color:var(--text-muted); font-style:italic;">${t.note}</div>` : '';
        const description = isSale
            ? `Entrega Mercadería${notes}`
            : `Pago Recibido${notes}`;

        const bags = isSale ? t.bags : '-';

        const debe = isSale ? formatCurrency(t.total) : '-';
        const haber = !isSale ? formatCurrency(t.amount) : '-';

        // Unicode icons for buttons
        const btnEdit = `<button class="btn-mini btn-edit" onclick="window.editTransactionTrigger('${t.id}')" title="Editar">\u270F\uFE0F</button>`;
        const btnDel = `<button class="btn-mini btn-delete" onclick="window.deleteTransaction('${t.id}', '${clientId}')" title="Borrar">\uD83D\uDDD1\uFE0F</button>`;

        tr.innerHTML = `
            <td style="padding:1rem;">${dateCell}</td>
            <td style="padding:1rem;">${description}</td>
            <td style="padding:1rem;">${bags}</td>
            <td style="padding:1rem; text-align:right; color:#f43f5e; font-weight:500;">${debe}</td>
            <td style="padding:1rem; text-align:right; color:var(--accent); font-weight:500;">${haber}</td>
            <td style="padding:1rem; text-align:right; font-weight:700;">${formatCurrency(runningBalance)}</td>
            <td style="padding:1rem;">
                <div class="actions-cell">
                    ${btnEdit}
                    ${btnDel}
                </div>
            </td>
        `;
        tbody.appendChild(tr);
    });
}
window.showClientDetails = showClientDetails;



// Sales Logic (Updated)
const saleForm = document.getElementById('saleForm');
const saleBags = document.getElementById('saleBags');
const salePrice = document.getElementById('salePrice');
const saleTotalDiv = document.getElementById('saleTotal');

// Helper to show formatted price while typing
const priceLabel = document.querySelector('label[for="salePrice"]');
// Let's create a helper span if not exists
let priceHelperC = document.getElementById('priceHelper');
if (!priceHelperC) {
    priceHelperC = document.createElement('div');
    priceHelperC.id = 'priceHelper';
    priceHelperC.style.color = 'var(--accent)';
    priceHelperC.style.fontSize = '0.9rem';
    priceHelperC.style.marginTop = '0.2rem';
    priceHelperC.textContent = '$ 0';
    try {
        if (salePrice && salePrice.parentNode) salePrice.parentNode.appendChild(priceHelperC);
    } catch (e) { }
}

const calculateSaleTotal = () => {
    const bags = parseFloat(saleBags.value) || 0;
    const priceVal = parseFloat(salePrice.value) || 0;

    // Update helper text
    priceHelperC.textContent = formatCurrency(priceVal);

    // Update total
    saleTotalDiv.textContent = formatCurrency(bags * priceVal);
};

saleBags.addEventListener('input', calculateSaleTotal);
salePrice.addEventListener('keyup', calculateSaleTotal);
salePrice.addEventListener('input', calculateSaleTotal);

saleForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const clientId = document.getElementById('saleClientSelect').value;
    const bags = parseFloat(saleBags.value);
    const price = parseFloat(salePrice.value);
    const note = document.getElementById('saleNote').value;

    if (!clientId) return alert('Selecciona un cliente');
    if (!bags || bags <= 0) return alert('Ingresa cantidad de bolsas válida');
    if (!price || price < 0) return alert('Ingresa precio válido');

    const today = getLocalDateString();
    const transaction = {
        id: Date.now().toString(),
        type: 'sale',
        clientId,
        bags,
        price, // Price per bag (Sale Price)
        cost: STATE.dailyCosts[today], // Cost per bag at time of sale
        total: bags * price,
        note,
        date: new Date().toISOString()
    };

    STATE.transactions.push(transaction);
    saveData();
    saleForm.reset();
    priceHelperC.textContent = '$ 0';
    calculateSaleTotal();

    // WhatsApp Notification
    sendWhatsAppNotification(clientId, transaction);

    showClientDetails(clientId);
});


// Client Payment Logic
const paymentForm = document.getElementById('paymentForm');
const paymentClientSelect = document.getElementById('paymentClientSelect');
const currentDebtDiv = document.getElementById('currentDebt');

paymentClientSelect.addEventListener('change', (e) => {
    const cid = e.target.value;
    if (cid) currentDebtDiv.textContent = formatCurrency(getClientBalance(cid));
});

paymentForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const cid = paymentClientSelect.value;
    const amount = parseFloat(document.getElementById('paymentAmount').value);
    const note = document.getElementById('paymentNote').value;
    if (!cid) return alert('Selecciona un cliente');

    const transaction = {
        id: Date.now().toString(),
        type: 'payment',
        clientId: cid,
        amount,
        note,
        date: new Date().toISOString()
    };
    STATE.transactions.push(transaction);
    saveData();
    paymentForm.reset();
    currentDebtDiv.textContent = '$0.00';

    // WhatsApp Notification
    sendWhatsAppNotification(cid, transaction);

    showClientDetails(cid);
});


// WhatsApp Integration Helper
function sendWhatsAppNotification(clientId, transaction) {
    const client = STATE.clients.find(c => c.id === clientId);
    if (!client || !client.contact) return;

    // Clean phone number (keep digits only)
    let phone = client.contact.replace(/[^\d]/g, '');

    if (phone.length < 8) return;

    const currentBalance = getClientBalance(clientId);
    const date = new Date(transaction.date).toLocaleDateString('es-CL');
    const isSale = transaction.type === 'sale';

    // Using Unicode Escapes for safety
    let message = `\uD83E\uDD54 *Apa la Papa - Nuevo Movimiento*\n\n`;
    message += `Estimado/a *${client.name}*,\n`;
    message += `Se ha registrado el siguiente movimiento el día ${date}:\n\n`;

    if (isSale) {
        message += `\uD83D\uDCE6 *Entrega de Mercadería*\n`;
        message += `├ Bolsas: *${transaction.bags}*\n`;
        message += `├ Precio: ${formatCurrency(transaction.price)}\n`;
        message += `└ Total: *${formatCurrency(transaction.total)}*\n`;
    } else {
        message += `\uD83D\uDCB0 *Pago Recibido*\n`;
        message += `└ Monto: *${formatCurrency(transaction.amount)}*\n`;
    }

    if (transaction.note) message += `\uD83D\uDCDD Nota: ${transaction.note}\n`;

    message += `\n--------------------------------\n`;
    message += `\uD83C\uDFE6 *SALDO ACTUAL: ${formatCurrency(currentBalance)}*`;

    // Encode and Open
    const url = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
    window.open(url, '_blank');
}

// Live Number Formatting Helper
const setupLiveFormat = (inputId, displayId = null) => {
    const input = document.getElementById(inputId);
    if (!input) return;

    let display = displayId ? document.getElementById(displayId) : null;
    if (!display) {
        display = document.createElement('div');
        display.style.fontSize = '0.9rem';
        display.style.color = 'var(--accent)';
        display.style.marginTop = '0.2rem';
        display.style.fontWeight = '700';
        input.parentNode.appendChild(display);
    }

    input.addEventListener('input', () => {
        const val = parseFloat(input.value);
        if (isNaN(val)) display.textContent = '';
        else display.textContent = formatCurrency(val);
    });
};

// Apply to all numeric inputs
setTimeout(() => {
    setupLiveFormat('paymentAmount');
    setupLiveFormat('salePrice');
    setupLiveFormat('todayCostPrice');
}, 500);


// Helpers
const updateSelectOptions = () => {
    const clientSelects = [document.getElementById('saleClientSelect'), document.getElementById('paymentClientSelect')];
    clientSelects.forEach(select => {
        const currentVal = select.value;
        select.innerHTML = '<option value="">Seleccionar Cliente...</option>';
        STATE.clients.forEach(client => {
            const opt = document.createElement('option');
            opt.value = client.id;
            opt.textContent = client.name;
            select.appendChild(opt);
        });
        select.value = currentVal;
    });
};


// Export to Excel (CSV)
document.getElementById('exportBtn').addEventListener('click', () => {
    if (STATE.transactions.length === 0) return alert('No hay datos para exportar.');

    // CSV Header (Using ; for Spanish Excel)
    let csvContent = "Fecha;Cliente;Movimiento;Bolsas;Debe ($);Haber ($);Saldo ($);Nota\n";

    // Strategy statement: Group by Client, then Date Ascending
    STATE.clients.forEach(client => {
        const clientTransactions = STATE.transactions
            .filter(t => t.clientId === client.id)
            .sort((a, b) => new Date(a.date) - new Date(b.date));

        if (clientTransactions.length === 0) return;

        let runningBalance = 0;

        clientTransactions.forEach(t => {
            const isSale = t.type === 'sale';

            if (isSale) runningBalance += (t.total || 0);
            else runningBalance -= (t.amount || 0);

            // Format Data
            const date = new Date(t.date).toLocaleDateString('es-CL');
            const clientName = client.name.replace(/;/g, '');
            const movimiento = isSale ? 'Entrega Mercaderia' : 'Pago Recibido';
            const bolsas = isSale ? (t.bags || 0) : '';

            const debe = isSale ? (t.total || 0) : 0;
            const haber = !isSale ? (t.amount || 0) : 0;
            const saldo = runningBalance;

            const nota = (t.note || '').replace(/;/g, ' - ').replace(/\n/g, ' ');

            // Construct Row
            csvContent += `${date};${clientName};${movimiento};${bolsas};${debe};${haber};${saldo};${nota}\n`;
        });
    });

    // Create Blob (Add BOM for Excel UTF-8)
    const blob = new Blob(["\uFEFF" + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `Cartola_ApaLaPapa_${new Date().toISOString().slice(0, 10)}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
});

// Initial Load
updateDashboard();
updateSelectOptions();

// --- BACKUP & RESTORE SYSTEM (JSON) ---

// 1. Create Backup
document.getElementById('backupBtn')?.addEventListener('click', () => {
    const dataStr = JSON.stringify(STATE, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Respaldo_ApaLaPapa_${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
});

// 2. Restore Backup
document.getElementById('importFile')?.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (!confirm('ATENCIÓN: Esto reemplazará TODOS los datos actuales con los del archivo de respaldo. ¿Estás seguro?')) {
        e.target.value = '';
        return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
        try {
            const data = JSON.parse(event.target.result);
            // Basic Validation
            if (!Array.isArray(data.clients) || !Array.isArray(data.transactions)) {
                throw new Error('Formato de archivo inválido.');
            }

            STATE.clients = data.clients;
            STATE.transactions = data.transactions;
            saveData();
            alert('¡Restauración completada con éxito!');
            location.reload();
        } catch (err) {
            alert('Error al leer el archivo de respaldo: ' + err.message);
        }
    };
    reader.readAsText(file);
});

// --- IMPORT CLIENT CSV (Carlota) ---

document.getElementById('importClientCsv')?.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file || !currentDetailClientId) return;

    if (!confirm('Se importarán los movimientos de este archivo al cliente actual. ¿Deseas continuar?')) {
        e.target.value = '';
        return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
        try {
            const text = event.target.result;
            const lines = text.split('\n');
            let importedCount = 0;

            // Skip header (row 0)
            for (let i = 1; i < lines.length; i++) {
                const line = lines[i].trim();
                if (!line) continue;

                // Expected: Fecha;Movimiento;Bolsas;Debe;Haber;Saldo;Nota
                const parts = line.split(';');
                if (parts.length < 5) continue; // Basic check

                const dateStr = parts[0]; // DD/MM/YYYY
                // Parse Date
                const [day, month, year] = dateStr.split('/');
                if (!day || !month || !year) continue;
                // Create Date Object (assume noon to avoid timezone shift issues)
                const dateObj = new Date(year, month - 1, day, 12, 0, 0);

                const bolsas = parseInt(parts[2]) || 0;
                const debe = parseFloat(parts[3]) || 0;
                const haber = parseFloat(parts[4]) || 0;
                const note = parts[6] || '';

                if (debe === 0 && haber === 0) continue;

                const isSale = debe > 0;
                let transaction = {
                    id: Date.now().toString() + Math.random().toString(36).substr(2, 5),
                    clientId: currentDetailClientId,
                    date: dateObj.toISOString(),
                    note: note + ' (Importado)'
                };

                if (isSale) {
                    transaction.type = 'sale';
                    transaction.bags = bolsas;
                    transaction.total = debe;
                    // Calc implied price
                    transaction.price = bolsas > 0 ? (debe / bolsas) : 0;
                } else {
                    transaction.type = 'payment';
                    transaction.amount = haber;
                }

                STATE.transactions.push(transaction);
                importedCount++;
            }

            if (importedCount > 0) {
                saveData();
                showClientDetails(currentDetailClientId);
                alert(`Se importaron ${importedCount} movimientos correctamente.`);
            } else {
                alert('No se encontraron movimientos válidos para importar.');
            }
        } catch (err) {
            alert('Error al procesar el archivo CSV: ' + err.message);
        }
    };
    reader.readAsText(file, 'utf-8'); // Ensure UTF-8
    e.target.value = ''; // Reset input
});

// --- PROFIT REPORTS ---
const initReportsView = () => {
    document.getElementById('profitResults').style.display = 'none';
    const today = getLocalDateString();
    document.getElementById('reportEnd').value = today;
    const lastWeek = new Date();
    lastWeek.setDate(lastWeek.getDate() - 7);
    document.getElementById('reportStart').value = getLocalDateString(lastWeek);
};

document.getElementById('calcProfitBtn')?.addEventListener('click', () => {
    const btn = document.getElementById('calcProfitBtn');
    const originalText = btn.textContent;
    btn.textContent = '⌛ Calculando Ganancias...';
    btn.disabled = true;

    // Reset visuals immediately
    document.getElementById('profitResults').style.display = 'none';
    const reportBody = document.getElementById('reportDetailsBody');
    if (reportBody) reportBody.innerHTML = '';

    const startStr = document.getElementById('reportStart').value;
    const endStr = document.getElementById('reportEnd').value;

    if (!startStr || !endStr) {
        btn.textContent = originalText;
        btn.disabled = false;
        return alert('Por favor selecciona ambas fechas.');
    }

    // Parse as Local Dates (Manually) to stay in the user's timezone context
    const [sY, sM, sD] = startStr.split('-').map(Number);
    const start = new Date(sY, sM - 1, sD, 0, 0, 0, 0);

    const [eY, eM, eD] = endStr.split('-').map(Number);
    const end = new Date(eY, eM - 1, eD, 23, 59, 59, 999);

    setTimeout(() => {
        let currentTotalRevenue = 0;
        let currentTotalCost = 0;
        let countSales = 0;

        const periodTransactions = STATE.transactions
            .filter(t => {
                if (!t.date) return false;
                const d = new Date(t.date);
                return d >= start && d <= end;
            })
            .sort((a, b) => new Date(a.date) - new Date(b.date));

        periodTransactions.forEach(t => {
            if (t.type === 'sale') {
                countSales++;
                const client = STATE.clients.find(c => c.id === t.clientId);
                const dayKey = getLocalDateString(t.date);

                // Priority: 1. Manual override cost, 2. Global cost for that day
                const costPerBag = (t.cost !== undefined && t.cost !== null) ? t.cost : STATE.dailyCosts[dayKey];

                const revenueAmount = (t.total || 0);
                const costAmount = (costPerBag !== undefined) ? ((t.bags || 0) * costPerBag) : 0;
                const profitAmount = revenueAmount - costAmount;

                currentTotalRevenue += revenueAmount;
                currentTotalCost += costAmount;

                if (reportBody) {
                    const tr = document.createElement('tr');
                    tr.style.borderBottom = '1px solid var(--border)';
                    tr.innerHTML = `
                        <td style="padding:0.8rem;">${formatDate(t.date, false)}</td>
                        <td style="padding:0.8rem;">${client ? client.name : 'Desconocido'}</td>
                        <td style="padding:0.8rem;">${t.bags || 0}</td>
                        <td style="padding:0.8rem; text-align:right;">${formatCurrency(revenueAmount)}</td>
                        <td style="padding:0.8rem; text-align:right;">${costPerBag ? formatCurrency(costAmount) : '<span style="color:#f43f5e">Falta Costo</span>'}</td>
                        <td style="padding:0.8rem; text-align:right; font-weight:700;">${formatCurrency(profitAmount)}</td>
                    `;
                    reportBody.appendChild(tr);
                }
            }
        });

        if (countSales === 0 && reportBody) {
            reportBody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:2rem; color:var(--text-muted)">No hay ventas en este periodo.</td></tr>';
        }

        const finalNetProfit = currentTotalRevenue - currentTotalCost;

        document.getElementById('reportRevenue').textContent = formatCurrency(currentTotalRevenue);
        document.getElementById('reportCost').textContent = formatCurrency(currentTotalCost);
        document.getElementById('reportNetProfit').textContent = formatCurrency(finalNetProfit);
        document.getElementById('reportNetProfit').style.color = finalNetProfit >= 0 ? 'var(--accent)' : '#f43f5e';
        document.getElementById('profitResults').style.display = 'block';

        btn.textContent = originalText;
        btn.disabled = false;
        console.log('Ganancia:', finalNetProfit);
    }, 400);
});

// --- CLOUD SYNC LOGIC ---
document.getElementById('cloudConfigBtn')?.addEventListener('click', () => {
    document.getElementById('googleScriptUrl').value = localStorage.getItem('potato_cloud_url') || '';
    document.getElementById('cloudModal').style.display = 'flex';
    document.getElementById('cloudStatus').textContent = '';
});

document.getElementById('closeCloudModal')?.addEventListener('click', () => {
    document.getElementById('cloudModal').style.display = 'none';
});

document.getElementById('saveCloudConfig')?.addEventListener('click', async () => {
    const url = document.getElementById('googleScriptUrl').value.trim();
    if (!url) {
        localStorage.removeItem('potato_cloud_url');
        return alert('URL eliminada. Sincronización desactivada.');
    }

    localStorage.setItem('potato_cloud_url', url);
    const status = document.getElementById('cloudStatus');
    status.textContent = '⏳ Probando conexión...';

    const success = await syncToCloud();
    if (success) {
        status.innerHTML = '<span style="color:var(--accent)">✅ ¡Vinculado con éxito! Revisa tu Drive.</span>';
        setTimeout(() => document.getElementById('cloudModal').style.display = 'none', 2000);
    } else {
        status.innerHTML = '<span style="color:#f43f5e">❌ Error. Revisa la URL y que el Script esté bien publicado.</span>';
    }
});

const syncToCloud = async (silent = false) => {
    const url = localStorage.getItem('potato_cloud_url');
    if (!url) return false;

    try {
        const response = await fetch(url, {
            method: 'POST',
            mode: 'no-cors', // Google Apps Script requires no-cors for simple posts
            body: JSON.stringify(STATE)
        });

        localStorage.setItem('potato_last_cloud_sync', new Date().toISOString());
        console.log('Nube: Copia de seguridad enviada.');
        return true;
    } catch (err) {
        console.error('Error en Cloud Sync:', err);
        return false;
    }
};

const checkAutoCloudSync = () => {
    const url = localStorage.getItem('potato_cloud_url');
    if (!url) return;

    const lastSync = localStorage.getItem('potato_last_cloud_sync');
    const today = getLocalDateString();

    // If never synced or last sync wasn't today
    if (!lastSync || getLocalDateString(new Date(lastSync)) !== today) {
        syncToCloud(true);
    }
};
document.getElementById('whatsappBackupBtn')?.addEventListener('click', () => {
    const dataStr = JSON.stringify(STATE);
    const phone = '5492262571710';
    const message = '*RESPALDO COMPLETO APA LA PAPA*\\nFecha: ' + new Date().toLocaleString() + '\\n\\nBase de Datos (JSON Copy):\\n' + dataStr.substring(0, 3000);
    const url = 'https://wa.me/' + phone + '?text=' + encodeURIComponent(message);
    window.open(url, '_blank');
});
