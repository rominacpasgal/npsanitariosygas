/* Mejoras de fechas, agenda, presupuestos y trazabilidad de equipos. */
(() => {
  if (!Array.isArray(db.stockItems)) db.stockItems = [];
  if (!Array.isArray(db.stockMoves)) db.stockMoves = [];
  const stockCodeTaken = code => db.stockItems.some(item => /^\d{1,5}$/.test(String(item.code||''))&&Number(item.code)===Number(code));
  const suggestedStockCode = () => {
    const codes=db.stockItems.map(item=>Number(item.code)).filter(code=>Number.isInteger(code)&&code>=1&&code<=99999);
    for(let code=(codes.length?Math.max(...codes):0)+1;code<=99999;code++)if(!stockCodeTaken(code))return String(code);
    for(let code=1;code<=99999;code++)if(!stockCodeTaken(code))return String(code);
    return '';
  };
  function normalizeIndividualStock(){
    if(db._individualStockSchema===1)return false;
    const used=new Set();let changed=false;const expanded=[];
    for(const original of db.stockItems){
      const count=Math.max(0,Math.floor(Number(original.quantity??original.qty??0)));
      const originalId=original.id||crypto.randomUUID();
      const units=count>0?count:1;
      for(let n=0;n<units;n++){
        const item=n===0?original:{...original,id:crypto.randomUUID(),code:''};
        item.id=n===0?originalId:item.id;item.quantity=count>0?1:0;delete item.qty;
        let code=String(item.code||'').trim();
        if(!/^\d{1,5}$/.test(code)||used.has(String(Number(code)))){code='';}
        if(!code){for(let candidate=1;candidate<=99999;candidate++){const value=String(candidate);if(!used.has(value)){code=value;break;}}}
        if(code){item.code=code;used.add(String(Number(code)));}else item.code='';
        expanded.push(item);
      }
      if(count!==Number(original.quantity??original.qty??0)||units!==1)changed=true;
    }
    db.stockItems=expanded;db._individualStockSchema=1;return true||changed;
  }
  normalizeIndividualStock();
  window.normalizeIndividualStock=normalizeIndividualStock;
  window.suggestedStockCode=suggestedStockCode;
  if (Array.isArray(updatedFields.job)) {
    updatedFields.job = updatedFields.job.filter(([name]) => !['materials','repairs','consumables'].includes(name));
    if (!updatedFields.job.some(([name])=>name==='requestDate')) updatedFields.job.splice(1,0,['requestDate','Fecha de solicitud','date']);
    const agendaDate=updatedFields.job.find(([name])=>name==='date');if(agendaDate)agendaDate[1]='Fecha agendada / visita';
    if (!updatedFields.job.some(([name])=>name==='realizedDate')) {
      const dateIndex=updatedFields.job.findIndex(([name])=>name==='date');
      updatedFields.job.splice(dateIndex+1,0,['realizedDate','Fecha de realización','date']);
    }
    updatedFields.job=updatedFields.job.filter(([name])=>!['paidAmount','paymentDate'].includes(name));
    const jobLabels={title:'Título',amount:'Costo de mano de obra ($)',requestDate:'Fecha de solicitud',date:'Fecha agendada / visita',realizedDate:'Fecha de realización',warrantyMonths:'Tiempo de garantía (meses)'};
    updatedFields.job.forEach(field=>{if(jobLabels[field[0]])field[1]=jobLabels[field[0]];});
    const jobOrder=['client','equipment','title','requestDate','date','realizedDate','time','status','description','amount','notes','warrantyMonths'];
    updatedFields.job=jobOrder.map(name=>updatedFields.job.find(field=>field[0]===name)).filter(Boolean);
  }
  if (updatedFields.quote && !updatedFields.quote.some(f => f[0] === 'extra')) {
    updatedFields.quote.push(['extra', 'Comentario adicional (opcional)', 'textarea', 1]);
  }
  if (updatedFields.quote && !updatedFields.quote.some(f => f[0] === 'title')) {
    updatedFields.quote.splice(1, 0, ['title', 'Título del trabajo', 'text', 1]);
  }
  if (updatedFields.quote) {
    updatedFields.quote=updatedFields.quote.filter(field=>field[0]!=='detail');
    const quoteLabels={title:'Título del trabajo',date:'Fecha del presupuesto',valid:'Válido hasta',status:'Estado',amount:'Costo de mano de obra ($)',extra:'Comentario adicional (opcional)'};
    updatedFields.quote.forEach(field=>{if(quoteLabels[field[0]])field[1]=quoteLabels[field[0]];});
    const quoteOrder=['client','title','date','valid','amount','status','extra'];
    updatedFields.quote=quoteOrder.map(name=>updatedFields.quote.find(field=>field[0]===name)).filter(Boolean);
  }
  const originalOpenForm = window.openForm;
  window.openForm = function (type, id = null) {
    originalOpenForm(type, id);
    if (type !== 'job') return;
    const form = document.getElementById('entryForm');
    const status = form.elements.namedItem('status');
    if (status && ![...status.options].some(o => o.value === 'Pendiente')) {
      status.insertAdjacentHTML('afterbegin', '<option>Pendiente</option>');
    }
    if (status && ![...status.options].some(o => o.value === 'Pagado')) status.insertAdjacentHTML('beforeend', '<option>Pagado</option>');
    const job = id ? db.jobs.find(j => j.id === id) : null;
    if (job && status) status.value = job.status || 'Agendado';
    let quoteId = form.elements.namedItem('quoteId');
    if (!quoteId) {
      quoteId = document.createElement('input'); quoteId.type = 'hidden'; quoteId.name = 'quoteId';
      form.appendChild(quoteId);
    }
    quoteId.value = job?.quoteId || '';
  };
  const entryForm = document.getElementById('entryForm');
  const originalSubmit = entryForm.onsubmit;
  entryForm.onsubmit = function (event) {
    const quoteId = entryForm.elements.namedItem('quoteId')?.value;
    const result = originalSubmit.call(this, event);
    if (quoteId) setTimeout(() => {
      const job = db.jobs.find(j => j.quoteId === quoteId);
      const quote = db.quotes.find(q => q.id === quoteId);
      if (job && quote && quote.jobId !== job.id) { quote.jobId = job.id; save(); }
    }, 0);
    return result;
  };

  const filter = document.getElementById('jobFilter');
  if (filter && ![...filter.options].some(o => o.value === 'Pendiente')) {
    filter.insertAdjacentHTML('beforeend', '<option>Pendiente</option>');
  }
  if (filter && ![...filter.options].some(o => o.value === 'Pagado')) filter.insertAdjacentHTML('beforeend', '<option>Pagado</option>');

  window.renderJobs = function (query = '') {
    const state = document.getElementById('jobFilter')?.value || '';
    const rows = db.jobs.filter(j => (!state || j.status === state) &&
      (!query || [clientName(j.client),j.title,j.address,j.description,...(j.materialItems||[]).map(m=>m.description),...(j.stockUsedItems||[]).flatMap(m=>[m.code,m.name])]
        .join(' ').toLowerCase().includes(query.toLowerCase())))
      .sort((a,b) => (b.realizedDate || b.date || '').localeCompare(a.realizedDate || a.date || '') || (b.time || '').localeCompare(a.time || ''));
    document.getElementById('jobsTable').innerHTML = rows.length ? rows.map(j => {
      const total = Number(j.amount || 0), paid = Number(j.paidAmount ?? (j.paid ? total : 0));
      const materialItems=Array.isArray(j.materialItems)?j.materialItems:[];
      const stockItems=j.stockUsedItems||[],materialsBilled=materialItems.reduce((sum,p)=>sum+Number(p.quantity||0)*Number(p.unitCost||0),0)+stockItems.reduce((sum,p)=>sum+Number(p.unitPrice||p.unitCost||0),0);
      const labor=Number(j.laborAmount??Math.max(0,total-materialsBilled));
      const equipment = db.equipment.find(e => e.id === j.equipment);
      const materialsSummary=materialItems.map(p=>`${p.quantity} × ${p.description} · ${money(Number(p.quantity||0)*Number(p.unitCost||0))}`).join(', '),stockSummary=stockItems.map(p=>`${p.code||'—'} · ${p.name} · ${money(Number(p.unitPrice||p.unitCost||0))}`).join(', ');
      const items = [['Mano de obra',money(labor)],['Materiales',money(materialsBilled)],['Detalle de materiales',materialsSummary],['Repuestos del stock',stockSummary],['Realizado',j.description],['Fecha de solicitud',j.requestDate?dateFmt(j.requestDate):'No registrada'],['Fecha de realización',dateFmt(j.realizedDate||(['Completado','Pendiente de cobro','Pagado'].includes(j.status)?j.date:''))],
        ['Cobros',paymentsFor(j).map(p=>`${dateFmt(p.date)}: ${money(p.amount)}`).join(' · ')],['Equipo',equipment ? [equipment.name,equipment.brand,equipment.model,equipment.installYear,equipment.type].filter(Boolean).join(' · ') : ''],
        ['Garantía',j.warrantyMonths ? `${j.warrantyMonths} meses` : 'No especificada'],['Observaciones',j.notes]].filter(x => x[1]);
      return `<tr><td><span class="muted">Solicitud:</span> ${j.requestDate?dateFmt(j.requestDate):'—'}<br><span class="muted">Realización:</span> ${dateFmt(j.realizedDate||(['Completado','Pendiente de cobro','Pagado'].includes(j.status)?j.date:''))}<br><span class="muted">Agenda:</span> ${dateFmt(j.date)} ${esc(j.time||'')}</td><td>${esc(clientName(j.client))}</td>
        <td><b>${esc(j.title||'Trabajo')}</b><br><details><summary class="link">Ver registro completo</summary><div class="row-desc" style="white-space:normal">${items.map(x=>`<b>${esc(x[0])}:</b> ${esc(x[1])}`).join('<br>')}</div></details></td>
        <td><select class="filter" style="padding:5px" onchange="setStatus('${j.id}',this.value)">${['Pendiente','Agendado','En curso','Completado','Pendiente de cobro','Pagado'].map(s=>`<option ${(total>0&&paid>=total?'Pagado':j.status)===s?'selected':''}>${s}</option>`).join('')}</select></td>
        <td>${money(total)}<br><span class="muted">Cobrado: ${money(paid)} · Saldo: ${money(Math.max(0,total-paid))}</span><details><summary class="link">Ver fechas de cobro</summary>${paymentsFor(j).map(p=>`${dateFmt(p.date)} · ${money(p.amount)}`).join('<br>')||'Sin cobros registrados'}</details></td>
        <td><button class="btn" style="padding:6px 9px" onclick="openForm('job','${j.id}')">Editar</button><br><button class="btn" style="padding:6px 9px;margin-top:5px" onclick="addPayment('${j.id}')">Anotar pago</button> <button class="btn" style="padding:6px 9px;margin-top:5px" onclick="deleteItem('jobs','${j.id}')">Eliminar</button></td></tr>`;
    }).join('') : '<tr><td colspan="6" class="empty">Todavía no hay trabajos registrados.</td></tr>';
  };

  window.setStatus = function (id, status) {
    const job = db.jobs.find(j => j.id === id); if (!job) return;
    if (status === 'Pagado') {
      const total = Number(job.amount || 0), previous = Number(job.paidAmount ?? (job.paid ? total : 0));
      if (total <= 0) { toast('Ingresá primero el importe total del trabajo para marcarlo como pagado.'); renderJobs(); return; }
      job.payments = paymentsFor(job).map(p => ({...p}));
      if (total > previous) job.payments.push({date:iso(),amount:total-previous});
      job.paidAmount = total; job.paid = true;
    }
    job.status = status;
    if (['Completado','Pendiente de cobro','Pagado'].includes(status) && !job.realizedDate) job.realizedDate = job.date || iso();
    if (['Completado','Pendiente de cobro','Pagado'].includes(status)) {
      const equipment = db.equipment.find(e => e.id === job.equipment);
      if (equipment && (!equipment.last || equipment.last < job.realizedDate)) equipment.last = job.realizedDate;
    }
    save();
  };
  window.addPayment=function(id){
    if(!db.jobs.some(j=>j.id===id))return;
    window.openForm('job',id);
    setTimeout(()=>{window.addJobPaymentRow({date:iso(),amount:''});document.getElementById('jobPaymentRows')?.scrollIntoView({behavior:'smooth',block:'center'});},0);
  };

  window.renderEquipment = function (query = '') {
    const rows = db.equipment.filter(e => !query || [e.name,clientName(e.client),e.brand,e.model,e.serial,e.type]
      .join(' ').toLowerCase().includes(query.toLowerCase()));
    document.getElementById('equipmentTable').innerHTML = rows.length ? rows.map(e => {
      const completed = db.jobs.filter(j => j.equipment === e.id && ['Completado','Pendiente de cobro','Pagado'].includes(j.status));
      const last = [e.last,...completed.map(j => j.realizedDate || j.date)].filter(Boolean).sort((a,b)=>b.localeCompare(a))[0] || '';
      return `<tr><td><b>${esc(e.name)}</b><br><span class="muted">${esc(e.observations||e.notes||'')}</span></td>
        <td>${esc(clientName(e.client))}</td><td>${esc(e.type||'—')}</td><td>${esc([e.brand,e.model].filter(Boolean).join(' / ')||'—')}</td>
        <td>${esc(e.installYear||'—')}</td><td>${dateFmt(last)}</td><td><button class="btn" style="padding:6px 9px" onclick="viewEquipmentHistory('${e.id}')">Historial</button><br><button class="btn" style="padding:6px 9px;margin-top:5px" onclick="openForm('equipment','${e.id}')">Editar</button> <button class="btn" style="padding:6px 9px;margin-top:5px" onclick="deleteItem('equipment','${e.id}')">Eliminar</button></td></tr>`;
    }).join('') : '<tr><td colspan="7" class="empty">Todavía no hay equipos registrados.</td></tr>';
  };

  window.viewEquipmentHistory = function (equipmentId) {
    const equipment = db.equipment.find(e => e.id === equipmentId); if (!equipment) return;
    let modal = document.getElementById('equipmentHistoryModal');
    if (!modal) {
      modal = document.createElement('div'); modal.id = 'equipmentHistoryModal'; modal.className = 'modal-back';
      modal.innerHTML = '<div class="modal"><div class="modal-head"><h2 id="equipmentHistoryTitle"></h2><button class="x" onclick="closeEquipmentHistory()">×</button></div><div class="modal-body" id="equipmentHistoryBody"></div><div class="modal-foot"><button class="btn" onclick="closeEquipmentHistory()">Cerrar</button></div></div>';
      modal.addEventListener('click',e=>{if(e.target===modal)closeEquipmentHistory()}); document.body.appendChild(modal);
    }
    const jobs = db.jobs.filter(j=>j.equipment===equipmentId && ['Completado','Pendiente de cobro','Pagado'].includes(j.status))
      .sort((a,b)=>(b.realizedDate||b.date||'').localeCompare(a.realizedDate||a.date||'') || (b.time||'').localeCompare(a.time||''));
    document.getElementById('equipmentHistoryTitle').textContent = `${equipment.name} · Historial de trabajos`;
    document.getElementById('equipmentHistoryBody').innerHTML = jobs.length ? jobs.map(j=>`<div class="row" style="display:block">
      <div class="row-title">${dateFmt(j.date)} · ${esc(j.title||'Trabajo realizado')}</div>
      <div class="row-desc" style="white-space:normal">${[['Fecha de solicitud',j.requestDate?dateFmt(j.requestDate):'No registrada'],['Fecha de realización',dateFmt(j.realizedDate||j.date)],['Descripción',j.description],['Materiales',(j.materialItems||[]).map(m=>`${m.quantity} × ${m.description} · ${money(Number(m.quantity||0)*Number(m.unitCost||0))}`).join(', ')],['Cobros',paymentsFor(j).map(p=>`${dateFmt(p.date)} ${money(p.amount)}`).join(', ')],['Garantía',j.warrantyMonths?`${j.warrantyMonths} meses`:'' ],['Observaciones',j.notes]].filter(x=>x[1]).map(x=>`<b>${esc(x[0])}:</b> ${esc(x[1])}`).join('<br>')}</div>
    </div>`).join('') : '<div class="empty">Todavía no hay trabajos realizados asociados a este equipo.</div>';
    modal.classList.add('open');
  };
  window.closeEquipmentHistory = function () { document.getElementById('equipmentHistoryModal')?.classList.remove('open'); };

  window.renderQuotes = function () {
    const rows = [...db.quotes].reverse();
    document.getElementById('quotesTable').innerHTML = rows.length ? rows.map(q => {
      const customer = db.clients.find(c=>c.id===q.client);
      const firstName = (customer?.name || '').trim().split(/\s+/)[0] || 'buen día';
      const title = (q.title || (q.detail || 'Trabajo solicitado').split(/\r?\n/)[0]).replace(/[.!?]+$/,'');
      const extra = q.extra ? `\n\nInformación adicional: ${q.extra}` : '';
      const message = `Hola, ${firstName}. ¡Buen día!\nDesde NP Sanitarios y Gas te compartimos el presupuesto solicitado:\n\nDetalle del trabajo: ${title}.\n\nMateriales y mano de obra:\n${q.detail || ''}${extra}\n\nTOTAL: ${money(q.amount)}\nValidez del presupuesto: ${q.valid ? dateFmt(q.valid) : 'sin fecha definida'}.\n\nSi estás de acuerdo con el presupuesto, podés responder a este mensaje para coordinar la realización del trabajo.\n¡Muchas gracias por tu consulta y por confiar en nosotros!\n\nNicolás Pérez\nNP Sanitarios y Gas`;
      const whatsapp = customer?.phone ? `<a class="btn" style="padding:6px 9px" target="_blank" rel="noopener" href="${waLink(customer.phone)}?text=${encodeURIComponent(message)}">Enviar por WhatsApp</a>` : '<span class="muted">Sin WhatsApp</span>';
      const schedule = q.status==='Aceptado' ? (q.jobId ? '<span class="badge done">Trabajo agendado</span>' : `<button class="btn primary" style="padding:6px 9px" onclick="scheduleQuote('${q.id}')">Agendar trabajo</button>`) : '';
      return `<tr><td>${dateFmt(q.date)}</td><td>${esc(clientName(q.client))}</td><td>${q.title?`<b>${esc(q.title)}</b><br>`:''}${esc(q.detail)}${q.extra?`<br><span class="muted">${esc(q.extra)}</span>`:''}</td>
        <td>${dateFmt(q.valid)}</td><td><span class="badge ${q.status==='Pendiente'?'pending':''}">${esc(q.status)}</span></td><td>${money(q.amount)}</td>
        <td><div style="display:grid;gap:5px">${whatsapp}${schedule}<button class="btn" style="padding:6px 9px" onclick="openForm('quote','${q.id}')">Editar</button><button class="btn" style="padding:6px 9px" onclick="deleteItem('quotes','${q.id}')">Eliminar</button></div></td></tr>`;
    }).join('') : '<tr><td colspan="7" class="empty">Todavía no hay presupuestos registrados.</td></tr>';
  };

  window.scheduleQuote = function (quoteId) {
    const quote = db.quotes.find(q=>q.id===quoteId); if (!quote || quote.status!=='Aceptado' || quote.jobId) return;
    window.openForm('job');
    const form = document.getElementById('entryForm');
    form.elements.namedItem('client').value = quote.client;
    form.elements.namedItem('title').value = `Presupuesto aprobado: ${(quote.title||quote.detail||'Trabajo').slice(0,55)}`;
    form.elements.namedItem('description').value = quote.detail||'';
    form.elements.namedItem('notes').value = quote.extra||'';
    const items=Array.isArray(quote.materialItems)?quote.materialItems:[],materialTotal=items.reduce((sum,item)=>sum+Number(item.quantity||0)*Number(item.unitCost||0),0)+(quote.stockItems||[]).reduce((sum,item)=>sum+Number(item.unitPrice||0),0),labor=Number(quote.laborAmount??Math.max(0,Number(quote.amount||0)-materialTotal));
    form.elements.namedItem('amount').value = labor;
    items.forEach(item=>window.addJobMaterialRow(item));
    window.updateJobMaterialSummary();
    for(const item of quote.stockItems||[])window.addJobStockRow({itemId:item.itemId,unitPrice:item.unitPrice});
    window.updateJobMaterialSummary();
    form.elements.namedItem('status').value = 'Agendado';
    form.elements.namedItem('quoteId').value = quote.id;
  };

  const oldDeleteItem = window.deleteItem;
  window.deleteItem = function (type, id) {
    if (type === 'clients') {
      const linked = [
        ['equipos',db.equipment.filter(x=>x.client===id).length],
        ['presupuestos',db.quotes.filter(x=>x.client===id).length],
        ['trabajos',db.jobs.filter(x=>x.client===id).length]
      ].filter(x=>x[1]);
      if (linked.length) {
        toast(`No se puede eliminar: el cliente tiene ${linked.map(x=>`${x[1]} ${x[0]}`).join(', ')} asociado(s).`);
        return;
      }
    }
    oldDeleteItem(type,id);
  };

  renderAll();
})();

/* Inventario: compras vinculables a trabajos y repuestos imputados a cada servicio. */
(() => {
  if (!Array.isArray(db.stockItems)) db.stockItems = [];
  if (!Array.isArray(db.stockMoves)) db.stockMoves = [];
  const nav = document.querySelector('.nav button[data-page="finanzas"]');
  if (nav && !document.querySelector('[data-page="stock"]')) {
    const button = document.createElement('button');
    button.dataset.page = 'stock'; button.innerHTML = '<span class="ico">▦</span>Stock de repuestos';
    button.onclick = () => navigate('stock'); nav.after(button);
  }
  if (!document.getElementById('page-stock')) {
    const section = document.createElement('section'); section.className = 'section'; section.id = 'page-stock';
    section.innerHTML = `<div class="heading"><div><div class="eyebrow">Inventario</div><h1>Stock de repuestos</h1><div class="sub">Cada unidad tiene su propio código numérico, aunque varias sean del mismo tipo.</div></div><div class="actions"><button class="btn primary" onclick="openStockItem()">＋ Nuevo repuesto</button><button class="btn" onclick="openForm('expense')">＋ Registrar compra</button></div></div><div class="toolbar"><input class="search" id="stockSearch" placeholder="Buscar repuesto por nombre o código…" oninput="renderStock()"><select class="filter" id="stockStateFilter" onchange="renderStock()"><option value="all">Todos los repuestos</option><option value="active">Activos</option><option value="inactive">Dados de baja</option></select></div><div class="panel table-wrap"><table class="data-table"><thead><tr><th><button type="button" class="link" style="border:0;background:transparent;padding:0;text-transform:uppercase;cursor:pointer" title="Ordenar por nombre" onclick="toggleStockNameSort()">Repuesto / código ↕</button></th><th>Disponibilidad</th><th>Costo unitario</th><th>Precio al cliente</th><th>Mínimo por tipo</th><th>Acciones / trabajo usado</th></tr></thead><tbody id="stockTable"></tbody></table></div><div class="info">Podés registrar repuestos recuperados sin cargar una compra. En un trabajo, las unidades seleccionadas se descuentan al pasar a “En curso” o a un estado realizado; cada una queda vinculada al trabajo donde se usó.</div>`;
    document.querySelector('main .content').appendChild(section);
  }
  const baseNavigate = window.navigate;
  window.navigate = function(page) {
    if (page !== 'stock') return baseNavigate(page);
    document.querySelectorAll('.nav button[data-page]').forEach(b => b.classList.toggle('active', b.dataset.page === page));
    document.querySelectorAll('.section').forEach(s => s.classList.toggle('active', s.id === 'page-stock'));
    document.getElementById('crumb').textContent = 'Stock de repuestos';
    document.getElementById('sidebar').classList.remove('open'); renderStock();
  };
  const qty = item => Number(item.quantity ?? item.qty ?? 0);
  function restoreStockUnits(item,count){
    if(!item)return;
    for(let n=0;n<count;n++){
      const available=db.stockItems.find(candidate=>candidate.id===item.id);
      if(available&&qty(available)<1){available.quantity=1;available.active=true;continue;}
      const code=window.suggestedStockCode();if(!code)continue;
      db.stockItems.push({...item,id:crypto.randomUUID(),code,quantity:1});
    }
  }
  function migrateLegacyWorkMaterials(){
    let changed=false;const migratedIds=new Set();
    for(const job of db.jobs){
      let legacyParts=Array.isArray(job.partsUsed)?job.partsUsed:[];
      if(typeof job.partsUsed==='string'){try{legacyParts=JSON.parse(job.partsUsed);if(!Array.isArray(legacyParts))legacyParts=[];}catch{legacyParts=[];}}
      const usageMoves=db.stockMoves.filter(m=>m.type==='usage'&&m.referenceId===job.id);
      if(legacyParts.length){
        const converted=legacyParts.map(p=>{
          const stockItem=db.stockItems.find(i=>i.id===p.itemId);
          const billedUnit=Number(p.unitPrice??stockItem?.unitPrice??p.unitCost??stockItem?.unitCost??0);
          const actualUnit=Number(p.unitCost??stockItem?.unitCost??billedUnit);
          const description=p.name||stockItem?.name||'Repuesto';
          return {description,quantity:Number(p.quantity||0),unitCost:billedUnit,purchaseCost:actualUnit,lineTotal:Number(p.quantity||0)*billedUnit};
        });
        job.materialItems=[...(Array.isArray(job.materialItems)?job.materialItems:[]),...converted];
        for(const p of legacyParts){const item=db.stockItems.find(i=>i.id===p.itemId);restoreStockUnits(item,Math.max(0,Math.floor(Number(p.quantity||0))));}
        migratedIds.add(job.id);changed=true;
      } else if(usageMoves.length){
        for(const movement of usageMoves){const item=db.stockItems.find(i=>i.id===movement.itemId);restoreStockUnits(item,Math.abs(Math.floor(Number(movement.quantity||0))));}
        migratedIds.add(job.id);changed=true;
      }
      if(legacyParts.length||Object.prototype.hasOwnProperty.call(job,'partsUsed')){delete job.partsUsed;changed=true;}
      if(Array.isArray(job.materialItems)&&job.materialItems.length){
        const materialTotal=job.materialItems.reduce((sum,m)=>sum+Number(m.quantity||0)*Number(m.unitCost||0),0);
        job.laborAmount??=Math.max(0,Number(job.amount||0)-materialTotal);
        job.materialAmount??=materialTotal;
      }
    }
    if(migratedIds.size)db.stockMoves=db.stockMoves.filter(m=>!(m.type==='usage'&&migratedIds.has(m.referenceId)));
    return changed;
  }
  let stockNameSort=0;
  window.toggleStockNameSort=function(){stockNameSort=stockNameSort===1?-1:1;window.renderStock();};
  window.renderStock = function() {
    const target = document.getElementById('stockTable'); if (!target) return;
    const search=(document.getElementById('stockSearch')?.value||'').trim().toLocaleLowerCase('es'),stateFilter=document.getElementById('stockStateFilter')?.value||'all';
    const items=db.stockItems.filter(item=>{
      const matchesSearch=!search||[item.name,item.code,item.observation].some(value=>String(value||'').toLocaleLowerCase('es').includes(search));
      const inactive=item.active===false,matchesState=stateFilter==='all'||(stateFilter==='inactive'?inactive:!inactive);
      return matchesSearch&&matchesState;
    }).sort((a,b)=>stockNameSort?stockNameSort*a.name.localeCompare(b.name,'es',{sensitivity:'base'})||Number(a.code)-Number(b.code):Number(a.code)-Number(b.code)||a.name.localeCompare(b.name,'es'));
    target.innerHTML = items.length ? items.map(item => {
      const availableByName=db.stockItems.filter(candidate=>candidate.name===item.name&&candidate.active!==false&&qty(candidate)>0).length;
      const low = Number(item.minimum || 0) > 0 && availableByName <= Number(item.minimum || 0);
      const usage=db.stockMoves.find(m=>m.type==='usage'&&m.itemId===item.id),usedJob=usage&&db.jobs.find(j=>j.id===usage.referenceId);
      const state=qty(item)>0?(item.active===false?'Inactivo':'Disponible'):usedJob?'Usado':item.active===false?'Inactivo':'No disponible';
      return `<tr style="${item.active===false?'opacity:.56;filter:grayscale(1);':''}"><td><b>${esc(item.name)}</b><br><span class="muted">Código ${esc(item.code||'—')}</span>${item.observation?`<br><span class="muted">${esc(item.observation)}</span>`:''}</td><td><b>${state}</b>${low&&item.active!==false?' <span class="badge pending">Stock bajo</span>':''}</td><td>${money(item.unitCost)}</td><td>${money(item.unitPrice)}</td><td>${Number(item.minimum||0)}</td><td><button class="btn" style="padding:6px 9px" onclick="viewStockHistory('${item.id}')">Movimientos</button> <button class="btn" style="padding:6px 9px" onclick="openStockItem('${item.id}')">Editar</button> <button class="btn" style="padding:6px 9px" onclick="toggleStockItem('${item.id}')">${item.active===false?'Activar':'Dar de baja'}</button> <button class="btn" style="padding:6px 9px" onclick="deleteStockItem('${item.id}')">Eliminar</button></td></tr>`;
    }).join('') : `<tr><td colspan="6" class="empty">${db.stockItems.length?'No hay repuestos que coincidan con la búsqueda y el filtro.':'Todavía no hay repuestos. Agregá uno o vinculá una compra a un artículo nuevo.'}</td></tr>`;
  };
  window.openStockItem = function(id=null) {
    const old = id ? db.stockItems.find(x=>x.id===id) : null;
    const modal = document.getElementById('modalBack'), fields = document.getElementById('formFields');
    document.getElementById('modalTitle').textContent = old ? 'Editar repuesto' : 'Nuevo repuesto';
    fields.innerHTML = `<div class="field"><label>Nombre del repuesto</label><input name="stockName" required></div><div class="field"><label>Código numérico (1 a 5 dígitos)</label><input name="stockCode" type="number" min="1" max="99999" step="1" required></div><div class="field"><label>Unidad</label><input name="stockUnit" value="u."></div><div class="field"><label>Observación</label><textarea name="stockObservation"></textarea></div><div class="field"><label>Unidades individuales a dar de alta</label><input name="stockQty" type="number" min="0" step="1" value="1"></div><div class="field"><label>Costo unitario ($)</label><input name="stockCost" type="number" min="0" step="0.01" value="0"></div><div class="field"><label>Precio al cliente ($)</label><input name="stockPrice" type="number" min="0" step="0.01" value="0"></div><div class="field"><label>Alerta de stock mínimo</label><input name="stockMin" type="number" min="0" step="1" value="0"></div>`;
    const f=document.getElementById('entryForm');f.elements.stockCode.value=old?.code||window.suggestedStockCode();
    if(old){f.elements.stockName.value=old.name;f.elements.stockUnit.value=old.unit||'u.';f.elements.stockObservation.value=old.observation||'';f.elements.stockQty.value=qty(old);f.elements.stockQty.disabled=true;f.elements.stockCost.value=old.unitCost||0;f.elements.stockPrice.value=old.unitPrice||0;f.elements.stockMin.value=old.minimum||0;}
    document.getElementById('entryForm').dataset.stockEdit=id||''; modal.classList.add('open');
  };
  window.viewStockHistory=function(id){
    const item=db.stockItems.find(entry=>entry.id===id);if(!item)return;
    let modal=document.getElementById('stockHistoryModal');
    if(!modal){modal=document.createElement('div');modal.id='stockHistoryModal';modal.className='modal-back';modal.innerHTML='<div class="modal"><div class="modal-head"><h2 id="stockHistoryTitle"></h2><button class="x" onclick="closeStockHistory()">×</button></div><div class="modal-body" id="stockHistoryBody"></div><div class="modal-foot"><button class="btn" onclick="closeStockHistory()">Cerrar</button></div></div>';modal.addEventListener('click',event=>{if(event.target===modal)window.closeStockHistory();});document.body.appendChild(modal);}
    const records=[],seenJobs=new Set(),seenExpenses=new Set();
    for(const expense of db.expenses){
      const created=(expense.stockItemsCreated||[]).includes(id),template=expense.stockItemId===id;
      if(created||template){const units=created?1:Number(expense.stockQty||0),amount=created&&Number(expense.stockQty)>0?Number(expense.amount||0)/Number(expense.stockQty):Number(expense.amount||0);records.push({date:expense.date,type:created?'Unidad comprada':'Compra asociada',detail:`${expense.detail||'Compra registrada'}${expense.category?` · ${expense.category}`:''}`,quantity:units,amount,orphan:false,refType:'expense',refId:expense.id});seenExpenses.add(expense.id);}
    }
    for(const job of db.jobs){
      const lines=(job.stockUsedItems||[]).filter(line=>line.itemId===id);
      for(const line of lines){const consumed=db.stockMoves.some(move=>move.type==='usage'&&move.itemId===id&&move.referenceId===job.id);records.push({date:consumed?(job.realizedDate||job.date):job.date,type:consumed?'Usado en trabajo':'Asignado a trabajo',detail:`${job.title||job.description||'Trabajo'} · ${line.code||item.code} · ${line.name||item.name}`,quantity:1,amount:line.purchaseCost,orphan:false,refType:'job',refId:job.id});seenJobs.add(job.id);}
    }
    for(const move of db.stockMoves.filter(entry=>entry.itemId===id)){
      if(move.type==='usage'&& !seenJobs.has(move.referenceId)){const job=db.jobs.find(entry=>entry.id===move.referenceId);records.push({date:move.date,type:job?'Uso registrado':'Movimiento huérfano',detail:job?(job.title||job.description||'Trabajo'):`Trabajo eliminado o inexistente (${move.referenceId||'sin referencia'})`,quantity:Math.abs(Number(move.quantity||0)),amount:move.unitCost,orphan:!job,refType:job?'job':'',refId:job?.id||''});if(job)seenJobs.add(job.id);}
      if(move.type==='purchase'&& !seenExpenses.has(move.referenceId)){const expense=db.expenses.find(entry=>entry.id===move.referenceId);records.push({date:move.date,type:expense?'Compra registrada':'Movimiento huérfano',detail:expense?expense.detail||'Compra registrada':`Compra eliminada o inexistente (${move.referenceId||'sin referencia'})`,quantity:Math.abs(Number(move.quantity||0)),amount:move.unitCost,orphan:!expense,refType:expense?'expense':'',refId:expense?.id||''});if(expense)seenExpenses.add(expense.id);}
    }
    records.sort((a,b)=>(b.date||'').localeCompare(a.date||''));
    document.getElementById('stockHistoryTitle').textContent=`Movimientos · ${item.code||'—'} · ${item.name}`;
    document.getElementById('stockHistoryBody').innerHTML=records.length?`<div class="panel table-wrap"><table class="data-table"><thead><tr><th>Fecha</th><th>Tipo</th><th>Detalle / referencia</th><th>Cantidad</th><th>Importe</th><th></th></tr></thead><tbody>${records.map(record=>`<tr><td>${dateFmt(record.date)}</td><td>${esc(record.type)}${record.orphan?' · huérfano':''}</td><td>${esc(record.detail)}</td><td>${record.quantity??'—'}</td><td>${record.amount!=null?money(record.amount):'—'}</td><td>${record.refType&&record.refId?`<button class="btn" style="padding:6px 9px" onclick="openStockRelated('${record.refType}','${record.refId}')">Abrir</button>`:'—'}</td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">No hay compras ni trabajos asociados a este repuesto.</div>';
    modal.classList.add('open');
  };
  window.closeStockHistory=()=>document.getElementById('stockHistoryModal')?.classList.remove('open');
  window.openStockRelated=function(type,id){window.closeStockHistory();if(type==='job')window.openForm('job',id);else if(type==='expense')window.openForm('expense',id);};
  window.toggleStockItem=function(id){const item=db.stockItems.find(entry=>entry.id===id);if(!item)return;item.active=item.active===false;save();renderStock();toast(item.active?'Repuesto reactivado':'Repuesto dado de baja; ya no aparece para asignar en trabajos o presupuestos');};
  const originalOpen = window.openForm;
  const dateToDisplay = value => /^\d{4}-\d{2}-\d{2}$/.test(value||'') ? value.split('-').reverse().join('/') : (value||'');
  const dateToISO = value => {
    const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec((value||'').trim());
    if (!match) return null;
    const [,day,month,year] = match, check = new Date(Number(year),Number(month)-1,Number(day));
    if(check.getFullYear()!==Number(year)||check.getMonth()!==Number(month)-1||check.getDate()!==Number(day)) return null;
    return `${year}-${month}-${day}`;
  };
  const enhanceDateInput = input => {
    if(!input||input.dataset.dateEnhanced==='1')return input;
    const stored=input.value||'',name=input.name;
    input.type='text';input.inputMode='numeric';input.placeholder='dd/mm/yyyy';input.autocomplete='off';input.dataset.dateText='1';input.dataset.dateEnhanced='1';input.value=dateToDisplay(stored);
    const wrap=document.createElement('div');wrap.style.cssText='position:relative;display:grid;grid-template-columns:minmax(0,1fr) 38px;gap:5px;align-items:center;min-width:0';
    input.parentNode.insertBefore(wrap,input);wrap.appendChild(input);
    const button=document.createElement('button');button.type='button';button.className='btn';button.textContent='📅';button.title='Elegir fecha';button.setAttribute('aria-label','Elegir fecha del calendario');button.style.cssText='padding:8px 9px;justify-content:center';
    const popup=document.createElement('div');popup.className='date-calendar-popup';popup.style.cssText='display:none;position:absolute;z-index:30;top:calc(100% + 4px);right:0;width:260px;max-height:280px;overflow:auto;padding:10px;background:white;border:1px solid var(--line);border-radius:10px;box-shadow:0 8px 24px #15394225';
    const renderCalendar=()=>{
      const parsed=dateToISO(input.value)||iso(),parts=parsed.split('-').map(Number),view=popup.dataset.view?popup.dataset.view.split('-').map(Number):[parts[0],parts[1]];
      const year=view[0],month=view[1],firstOffset=(new Date(year,month-1,1).getDay()+6)%7,days=new Date(year,month,0).getDate(),monthLabel=new Date(year,month-1,1).toLocaleDateString('es-AR',{month:'long',year:'numeric'});
      popup.innerHTML=`<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px"><button type="button" data-cal-prev class="btn" style="padding:4px 9px">‹</button><b style="text-transform:capitalize">${esc(monthLabel)}</b><button type="button" data-cal-next class="btn" style="padding:4px 9px">›</button></div><div style="display:grid;grid-template-columns:repeat(7,1fr);gap:3px;text-align:center;font-size:11px;color:var(--muted)">${['L','M','M','J','V','S','D'].map(d=>`<span style="padding:4px">${d}</span>`).join('')}${Array.from({length:firstOffset},()=>'<span></span>').join('')}${Array.from({length:days},(_,i)=>{const day=i+1,value=`${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`,selected=value===parsed;return `<button type="button" data-cal-date="${value}" style="padding:6px 2px;border:0;border-radius:6px;background:${selected?'var(--teal)':'white'};color:${selected?'white':'var(--ink)'}">${day}</button>`}).join('')}</div>`;
      popup.querySelector('[data-cal-prev]').onclick=event=>{event.stopPropagation();const d=new Date(year,month-2,1);popup.dataset.view=`${d.getFullYear()}-${d.getMonth()+1}`;renderCalendar();};
      popup.querySelector('[data-cal-next]').onclick=event=>{event.stopPropagation();const d=new Date(year,month,1);popup.dataset.view=`${d.getFullYear()}-${d.getMonth()+1}`;renderCalendar();};
      popup.querySelectorAll('[data-cal-date]').forEach(day=>day.onclick=event=>{event.stopPropagation();input.value=dateToDisplay(day.dataset.calDate);input.dispatchEvent(new Event('input',{bubbles:true}));popup.style.display='none';popup.dataset.view='';});
    };
    button.onclick=event=>{event.stopPropagation();const opening=popup.style.display==='none';document.querySelectorAll('.date-calendar-popup').forEach(other=>{other.style.display='none';other.dataset.view='';});if(opening){const rect=button.getBoundingClientRect();popup.style.bottom=rect.bottom+284>window.innerHeight?'calc(100% + 4px)':'auto';popup.style.top=rect.bottom+284>window.innerHeight?'auto':'calc(100% + 4px)';popup.dataset.view='';renderCalendar();popup.style.display='block';}};
    input.addEventListener('input',()=>{const parsed=dateToISO(input.value);if(parsed)popup.dataset.view='';});
    if(!window.NP_DATE_CALENDAR_CLOSE_LISTENER){document.addEventListener('click',event=>document.querySelectorAll('.date-calendar-popup').forEach(calendar=>{if(!calendar.parentElement?.contains(event.target)){calendar.style.display='none';calendar.dataset.view='';}}));window.NP_DATE_CALENDAR_CLOSE_LISTENER=true;}
    wrap.append(button,popup);input.name=name;return input;
  };
  const decorateDateFields = form => form.querySelectorAll('input[type="date"]').forEach(enhanceDateInput);
  window.addJobMaterialRow=function(item={}){
    const container=document.getElementById('jobMaterialRows');if(!container)return;
    const row=document.createElement('div');row.className='job-material-row';row.style.cssText='display:grid;grid-template-columns:minmax(150px,1.5fr) 90px 130px 100px 38px;gap:7px;align-items:end;padding:8px 0;border-bottom:1px solid var(--line)';
    row.innerHTML=`<div class="field"><label>Repuesto o material</label><input data-material-description type="text" value="${esc(item.description||'')}" placeholder="Ej.: flexible"></div><div class="field"><label>Cantidad (entera)</label><input data-material-quantity type="number" min="1" step="1" inputmode="numeric" value="${item.quantity??1}"></div><div class="field"><label>Costo unitario ($)</label><input data-material-unit-cost type="number" min="0" step="0.01" value="${item.unitCost??''}"></div><div class="field"><label>Subtotal</label><strong data-material-subtotal>$ 0</strong></div><button type="button" class="btn" aria-label="Quitar renglón" title="Quitar renglón">×</button>`;
    row.querySelectorAll('input').forEach(input=>input.addEventListener('input',window.updateJobMaterialSummary));
    row.querySelector('button').onclick=()=>{row.remove();window.updateJobMaterialSummary();};container.appendChild(row);window.updateJobMaterialSummary();
  };
  window.addJobPaymentRow=function(payment={}){
    const container=document.getElementById('jobPaymentRows');if(!container)return;
    const row=document.createElement('div');row.className='job-payment-row';row.style.cssText='display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) 38px;gap:7px;align-items:end;padding:8px 0;border-bottom:1px solid var(--line)';
    row.innerHTML=`<div class="field"><label>Fecha del cobro</label><input type="date" data-payment-date value="${esc(payment.date||iso())}"></div><div class="field"><label>Monto ($)</label><input type="number" data-payment-amount min="0" step="0.01" value="${esc(payment.amount??'')}" placeholder="0"></div><button type="button" class="btn" data-remove-payment aria-label="Quitar cobro" title="Quitar cobro">×</button>`;
    enhanceDateInput(row.querySelector('[data-payment-date]'));
    row.querySelector('[data-payment-amount]').addEventListener('input',window.updateJobPaymentSummary);
    row.querySelector('[data-remove-payment]').onclick=()=>{row.remove();window.updateJobPaymentSummary();};container.appendChild(row);window.updateJobPaymentSummary();
  };
  window.updateJobPaymentSummary=function(){
    const form=document.getElementById('entryForm'),container=document.getElementById('jobPaymentRows');if(!form||!container)return;
    const paid=[...container.querySelectorAll('[data-payment-amount]')].reduce((sum,input)=>sum+Number(input.value||0),0);
    const labor=Number(form.elements.namedItem('amount')?.value||0),materials=[...document.querySelectorAll('#jobMaterialRows .job-material-row')].reduce((sum,row)=>sum+Number(row.querySelector('[data-material-quantity]').value||0)*Number(row.querySelector('[data-material-unit-cost]').value||0),0),stock=[...document.querySelectorAll('#jobStockRows [data-stock-price]')].reduce((sum,input)=>sum+Number(input.value||0),0),total=labor+materials+stock,due=Math.max(0,total-paid),summary=document.getElementById('jobPaymentSummary');
    if(summary)summary.innerHTML=`<b>Total del trabajo:</b> ${money(total)} · <b>Total cobrado:</b> ${money(paid)} · <b>Saldo pendiente:</b> <span style="color:${due>0?'var(--red)':'var(--green)'};font-weight:700">${money(due)}</span>`;
  };
  window.updateJobMaterialSummary=function(){
    const form=document.getElementById('entryForm'),container=document.getElementById('jobMaterialRows');if(!form||!container)return;
    let materialTotal=0;
    container.querySelectorAll('.job-material-row').forEach(row=>{
      const quantity=Number(row.querySelector('[data-material-quantity]').value||0),cost=Number(row.querySelector('[data-material-unit-cost]').value||0),subtotal=quantity*cost;
      row.querySelector('[data-material-subtotal]').textContent=money(subtotal);materialTotal+=subtotal;
    });
      const stockTotal=[...document.querySelectorAll('#jobStockRows .job-stock-row')].reduce((sum,row)=>sum+Number(row.querySelector('[data-stock-price]').value||0),0);
    const labor=Number(form.elements.namedItem('amount')?.value||0),total=labor+materialTotal+stockTotal,summary=document.getElementById('jobPriceBreakdown');
    if(summary)summary.innerHTML=`<b>Mano de obra:</b> ${money(labor)} · <b>Materiales:</b> ${money(materialTotal+stockTotal)} · <b>Total del trabajo:</b> ${money(total)}`;
    window.updateJobPaymentSummary?.();
  };
  function stockOptions(selectedId='',allowUnavailable=[]){
    const allowed=new Set(allowUnavailable);
    return '<option value="">Seleccionar repuesto del stock</option>'+db.stockItems.filter(item=>item.id===selectedId||allowed.has(item.id)||(item.active!==false&&qty(item)>0)).sort((a,b)=>Number(a.code)-Number(b.code)).map(item=>`<option value="${item.id}" ${item.id===selectedId?'selected':''}>${esc(item.code||'—')} · ${esc(item.name)}</option>`).join('');
  }
  window.addJobStockRow=function(line={}){
    const container=document.getElementById('jobStockRows');if(!container)return;
    const oldJob=db.jobs.find(job=>job.id===currentEditId),allowed=(oldJob?.stockUsedItems||[]).map(item=>item.itemId);
    const row=document.createElement('div');row.className='job-stock-row';row.style.cssText='display:grid;grid-template-columns:minmax(180px,1.5fr) minmax(110px,1fr) 100px 38px;gap:7px;align-items:end;padding:8px 0;border-bottom:1px solid var(--line)';
    row.innerHTML=`<div class="field"><label>Repuesto (código · nombre)</label><select data-stock-select>${stockOptions(line.itemId||'',allowed)}</select></div><div class="field"><label>Precio al cliente ($)</label><input data-stock-price type="number" min="0" step="0.01" value="${line.unitPrice??line.unitCost??''}"></div><div class="field"><label>Subtotal</label><strong data-stock-subtotal>${money(line.unitPrice??line.unitCost??0)}</strong></div><button type="button" class="btn" data-remove-stock>×</button>`;
    const select=row.querySelector('[data-stock-select]'),price=row.querySelector('[data-stock-price]');
    if(!line.unitPrice&&!line.unitCost)price.value='';
    select.onchange=()=>{const item=db.stockItems.find(i=>i.id===select.value);if(item)price.value=String(item.unitPrice??item.unitCost??0);else price.value='';window.updateJobMaterialSummary();};
    price.oninput=window.updateJobMaterialSummary;row.querySelector('[data-remove-stock]').onclick=()=>{row.remove();window.updateJobMaterialSummary();};container.appendChild(row);window.updateJobMaterialSummary();
  };
  window.addQuoteStockRow=function(line={}){
    const container=document.getElementById('quoteStockRows');if(!container)return;
    const row=document.createElement('div');row.className='quote-stock-row';row.style.cssText='display:grid;grid-template-columns:minmax(180px,1.5fr) minmax(110px,1fr) 100px 38px;gap:7px;align-items:end;padding:8px 0;border-bottom:1px solid var(--line)';
    row.innerHTML=`<div class="field"><label>Repuesto (código · nombre)</label><select data-quote-stock-select>${stockOptions(line.itemId||'')}</select></div><div class="field"><label>Precio al cliente ($)</label><input data-quote-stock-price type="number" min="0" step="0.01" value="${line.unitPrice??''}"></div><div class="field"><label>Subtotal</label><strong data-quote-stock-subtotal>${money(line.unitPrice||0)}</strong></div><button type="button" class="btn" data-remove-quote-stock>×</button>`;
    const select=row.querySelector('[data-quote-stock-select]'),price=row.querySelector('[data-quote-stock-price]');
    if(!line.unitPrice)price.value='';
    select.onchange=()=>{const item=db.stockItems.find(i=>i.id===select.value);if(item)price.value=String(item.unitPrice??item.unitCost??0);else price.value='';window.updateQuoteMaterialSummary();};
    price.oninput=window.updateQuoteMaterialSummary;row.querySelector('[data-remove-quote-stock]').onclick=()=>{row.remove();window.updateQuoteMaterialSummary();};container.appendChild(row);window.updateQuoteMaterialSummary();
  };
  window.addQuoteMaterialRow=function(item={}){
    const container=document.getElementById('quoteMaterialRows');if(!container)return;
    const row=document.createElement('div');row.className='quote-material-row';row.style.cssText='display:grid;grid-template-columns:minmax(0,1.5fr) 90px minmax(110px,1fr) 100px 38px;gap:7px;align-items:end;padding:8px 0;border-bottom:1px solid var(--line)';
    row.innerHTML=`<div class="field"><label>Repuesto o material</label><input data-quote-material-description type="text" value="${esc(item.description||'')}" placeholder="Ej.: flexible"></div><div class="field"><label>Cantidad (entera)</label><input data-quote-material-quantity type="number" min="1" step="1" inputmode="numeric" value="${item.quantity??1}"></div><div class="field"><label>Costo unitario ($)</label><input data-quote-material-cost type="number" min="0" step="0.01" value="${item.unitCost??''}"></div><div class="field"><label>Subtotal</label><strong data-quote-material-subtotal>$ 0</strong></div><button type="button" class="btn" data-remove-quote-material aria-label="Quitar material" title="Quitar material">×</button>`;
    row.querySelectorAll('input').forEach(input=>input.addEventListener('input',window.updateQuoteMaterialSummary));
    row.querySelector('[data-remove-quote-material]').onclick=()=>{row.remove();window.updateQuoteMaterialSummary();};container.appendChild(row);window.updateQuoteMaterialSummary();
  };
  window.updateQuoteMaterialSummary=function(){
    const form=document.getElementById('entryForm'),container=document.getElementById('quoteMaterialRows');if(!form||!container)return;
    let materialTotal=0;
    container.querySelectorAll('.quote-material-row').forEach(row=>{const quantity=Number(row.querySelector('[data-quote-material-quantity]').value||0),cost=Number(row.querySelector('[data-quote-material-cost]').value||0),subtotal=quantity*cost;row.querySelector('[data-quote-material-subtotal]').textContent=money(subtotal);materialTotal+=subtotal;});
    const stockTotal=[...document.querySelectorAll('#quoteStockRows .quote-stock-row')].reduce((sum,row)=>{const price=Number(row.querySelector('[data-quote-stock-price]').value||0);row.querySelector('[data-quote-stock-subtotal]').textContent=money(price);return sum+price;},0);
    const labor=Number(form.elements.namedItem('amount')?.value||0),total=labor+materialTotal+stockTotal,summary=document.getElementById('quotePriceBreakdown');
    if(summary)summary.innerHTML=`<b>Mano de obra:</b> ${money(labor)} · <b>Materiales:</b> ${money(materialTotal)} · <b>Total del presupuesto:</b> ${money(total)}`;
  };
  window.openForm = function(type,id=null) {
    if(type==='stockItem') return openStockItem(id);
    originalOpen(type,id);
    const form=document.getElementById('entryForm');
    decorateDateFields(form);
    if(type==='quote'){
      const quote=id?db.quotes.find(q=>q.id===id):null,items=Array.isArray(quote?.materialItems)?quote.materialItems:[],itemsTotal=items.reduce((sum,item)=>sum+Number(item.quantity||0)*Number(item.unitCost||0),0),amount=form.elements.namedItem('amount');
      const amountLabel=[...form.querySelectorAll('label')].find(label=>label.parentElement.querySelector('[name="amount"]'));if(amountLabel)amountLabel.textContent='Costo de mano de obra ($)';
      if(amount)amount.value=String(quote?Number(quote.laborAmount??Math.max(0,Number(quote.amount||0)-itemsTotal)):Number(amount.value||0));
      const extra=form.elements.namedItem('extra');if(extra&&quote&&!items.length){const preserved=[quote.detail,quote.extra].map(value=>String(value||'').trim()).filter((value,index,array)=>value&&array.indexOf(value)===index);if(preserved.length)extra.value=preserved.join('\n\n');}
      const amountField=amount?.closest('.field');
      amountField?.insertAdjacentHTML('afterend',`<div class="field full"><label>Repuestos o materiales del presupuesto</label><div id="quoteMaterialRows" style="border:1px solid var(--line);border-radius:8px;padding:8px"></div><button type="button" class="btn" style="justify-self:start" onclick="addQuoteMaterialRow()">＋ Agregar renglón</button><small class="muted">Ingresá cada material con cantidad y costo unitario.</small></div><div class="field full"><label>Repuestos del stock</label><div id="quoteStockRows" style="border:1px solid var(--line);border-radius:8px;padding:8px"></div><button type="button" class="btn" style="justify-self:start" onclick="addQuoteStockRow()">＋ Agregar repuesto del stock</button><small class="muted">Seleccioná por código y nombre y ajustá el precio cotizado. El resumen para el cliente agrupa todos los materiales.</small></div><div class="field full"><div id="quotePriceBreakdown" class="info" style="margin:0"></div></div>`);
      items.forEach(item=>window.addQuoteMaterialRow(item));
      (quote?.stockItems||[]).forEach(item=>window.addQuoteStockRow(item));
      const extraField=extra?.closest('.field');if(extraField)extraField.insertAdjacentHTML('beforebegin','<div class="field full"><small class="muted">Este comentario se agrega al mensaje de WhatsApp como información adicional.</small></div>');
      if(amount)amount.oninput=window.updateQuoteMaterialSummary;
      window.updateQuoteMaterialSummary();
    }
    if(type==='expense') {
      const clientField=form.elements.namedItem('client');
      const jobOptions=db.jobs.map(j=>`<option value="${j.id}">${dateFmt(j.date)} · ${esc(clientName(j.client))} · ${esc(j.title||'Trabajo')}</option>`).join('');
      const itemOptions=db.stockItems.map(i=>`<option value="${i.id}">${esc(i.code||'—')} · ${esc(i.name)} (stock: ${qty(i)})</option>`).join('');
      const fields=document.getElementById('formFields');
      fields.insertAdjacentHTML('beforeend',`<div class="field"><label>Asociar a un trabajo (opcional)</label><select name="jobRef"><option value="">Sin asociar</option>${jobOptions}</select></div><div class="field"><label>Sumar esta compra al stock (opcional)</label><select name="stockItemId"><option value="">No es un repuesto de stock</option>${itemOptions}</select></div><div class="field"><label>Cantidad comprada (unidades enteras)</label><input name="stockQty" type="number" min="0" step="1" value="0" inputmode="numeric"></div>`);
      const expense=id?db.expenses.find(e=>e.id===id):null;
      if(expense){form.elements.jobRef.value=expense.jobRef||'';form.elements.stockItemId.value=expense.stockItemId||'';form.elements.stockQty.value=expense.stockQty||0;}
    }
    if(type==='job') {
      const clientSelect=form.elements.namedItem('client'),equipmentSelect=form.elements.namedItem('equipment');
      if(clientSelect&&equipmentSelect){
        const refreshEquipment=(clientId,keepId='')=>{
          const options=db.equipment.filter(e=>e.client===clientId);
          equipmentSelect.innerHTML='<option value="">No especificado</option>'+options.map(e=>`<option value="${e.id}">${esc(clientName(e.client))} · ${esc(e.name)} ${esc(e.brand||'')}</option>`).join('');
          equipmentSelect.value=options.some(e=>e.id===keepId)?keepId:'';
        };
        refreshEquipment(clientSelect.value,equipmentSelect.value);
        clientSelect.addEventListener('change',()=>refreshEquipment(clientSelect.value,''));
      }
      const dateInput=form.elements.namedItem('date');
      if(dateInput){const currentDate=dateInput.value;dateInput.value=dateToDisplay(currentDate);}
      const requestDateInput=form.elements.namedItem('requestDate');
      if(requestDateInput){const currentDate=requestDateInput.value;requestDateInput.value=dateToDisplay(currentDate||(!id?iso():''));}
      const realizedDateInput=form.elements.namedItem('realizedDate');
      if(realizedDateInput){const currentDate=realizedDateInput.value;realizedDateInput.value=dateToDisplay(currentDate);}
      const statusSelect=form.elements.namedItem('status');
      if(statusSelect&&!Array.from(statusSelect.options).some(o=>o.value==='Pagado'))statusSelect.insertAdjacentHTML('beforeend','<option>Pagado</option>');
      if(statusSelect){statusSelect.addEventListener('change',()=>{
        if(['Completado','Pendiente de cobro','Pagado'].includes(statusSelect.value)&&realizedDateInput&&!realizedDateInput.value)realizedDateInput.value=dateToDisplay(form.elements.namedItem('date')?.value||iso());
        if(statusSelect.value==='Pagado'){
          const laborNow=Number(form.elements.namedItem('amount')?.value||0),materialsNow=[...document.querySelectorAll('#jobMaterialRows .job-material-row')].reduce((sum,row)=>sum+Number(row.querySelector('[data-material-quantity]').value||0)*Number(row.querySelector('[data-material-unit-cost]').value||0),0),paidNow=[...document.querySelectorAll('#jobPaymentRows [data-payment-amount]')].reduce((sum,input)=>sum+Number(input.value||0),0),remainder=laborNow+materialsNow-paidNow;
          if(remainder>0)window.addJobPaymentRow({date:iso(),amount:remainder});
        }
        window.updateJobMaterialSummary();
      });}
      const amount=form.elements.namedItem('amount');
      const label=[...form.querySelectorAll('label')].find(l=>l.parentElement.querySelector('[name="amount"]'));
      if(label) label.textContent='Costo de mano de obra ($)';
      const job=id?db.jobs.find(j=>j.id===id):null;
      const materialItems=Array.isArray(job?.materialItems)?job.materialItems:[];
      const existingMaterialsTotal=materialItems.reduce((sum,p)=>sum+Number(p.quantity||0)*Number(p.unitCost||0),0);
      const labor=job?Number(job.laborAmount??Math.max(0,Number(job.amount||0)-existingMaterialsTotal)):Number(amount?.value||0);
      if(amount)amount.value=String(labor);
      const amountField=amount?.closest('.field');
      amountField?.insertAdjacentHTML('afterend',`<div class="field full"><label>Repuestos o materiales del trabajo</label><div id="jobMaterialRows" style="border:1px solid var(--line);border-radius:8px;padding:8px"></div><button type="button" class="btn" style="justify-self:start" onclick="addJobMaterialRow()">＋ Agregar renglón</button><small class="muted">Ingresá descripción, cantidad y costo unitario de cada material.</small></div><div class="field full"><label>Repuestos del stock</label><div id="jobStockRows" style="border:1px solid var(--line);border-radius:8px;padding:8px"></div><button type="button" class="btn" style="justify-self:start" onclick="addJobStockRow()">＋ Agregar repuesto del stock</button><small class="muted">Solo aparecen unidades disponibles. El precio al cliente puede modificarse; al pasar el trabajo a En curso o a un estado realizado, la unidad se descuenta.</small></div><div class="field full"><div id="jobPriceBreakdown" class="info" style="margin:0"></div></div>`);
      materialItems.filter(item=>!item.stockItemId).forEach(item=>window.addJobMaterialRow(item));
      (job?.stockUsedItems||[]).forEach(item=>window.addJobStockRow(item));
      if(amount)amount.oninput=window.updateJobMaterialSummary;
      const paymentFields=document.createElement('div');paymentFields.className='field full';paymentFields.innerHTML='<label>Cobros / pagos parciales</label><div id="jobPaymentRows" style="border:1px solid var(--line);border-radius:8px;padding:8px"></div><button type="button" class="btn" style="justify-self:start" onclick="addJobPaymentRow()">＋ Agregar cobro</button><div id="jobPaymentSummary" class="info" style="margin:0"></div><small class="muted">Podés anotar cada pago con su fecha y monto. El saldo se actualiza automáticamente.</small>';
      document.getElementById('formFields').appendChild(paymentFields);
      const existingPayments=paymentsFor(job||{}).filter(p=>Number(p.amount||0)>0);
      if(existingPayments.length)existingPayments.forEach(payment=>window.addJobPaymentRow(payment));else window.addJobPaymentRow({date:iso(),amount:''});
      window.updateJobMaterialSummary();
    }
  };
  const originalSubmit=document.getElementById('entryForm').onsubmit;
  document.getElementById('entryForm').onsubmit=function(event) {
    const form=this, field=name=>form.elements.namedItem(name);
    if(form.dataset.stockSubmitBusy==='1'){event.preventDefault();return false;}
    if(document.getElementById('modalTitle').textContent.includes('repuesto')) {
      event.preventDefault(); const id=form.dataset.stockEdit, old=id?db.stockItems.find(x=>x.id===id):null;
      const name=form.elements.stockName.value.trim();if(!name){toast('Ingresá el nombre del repuesto');return false;}
      const code=form.elements.stockCode.value.trim(),quantity=Number(form.elements.stockQty.value||0);
      if(!/^\d{1,5}$/.test(code)||Number(code)<1||Number(code)>99999){toast('El código debe tener entre 1 y 5 dígitos numéricos.');return false;}
      if(db.stockItems.some(item=>/^\d{1,5}$/.test(String(item.code||''))&&Number(item.code)===Number(code)&&item.id!==old?.id)){toast('Ese código ya está asignado a otro repuesto.');return false;}
      if(!old&&(!Number.isInteger(quantity)||quantity<0)){toast('La cantidad inicial debe ser un número entero.');return false;}
      const base={name,unit:form.elements.stockUnit.value.trim()||'u.',observation:form.elements.stockObservation.value.trim(),unitCost:Number(form.elements.stockCost.value||0),unitPrice:Number(form.elements.stockPrice.value||0),minimum:Number(form.elements.stockMin.value||0),active:old?old.active!==false:true};
      if(old){Object.assign(old,base,{code});}
      else{
        const first={id:crypto.randomUUID(),...base,code,quantity:quantity>0?1:0};db.stockItems.push(first);
        for(let n=1;n<quantity;n++){const nextCode=window.suggestedStockCode();if(!nextCode){toast('No quedan códigos numéricos disponibles (máximo 99999).');return false;}db.stockItems.push({...base,id:crypto.randomUUID(),code:nextCode,quantity:1});}
      }
      save();closeModal();form.reset();delete form.dataset.stockEdit;toast(old?'Repuesto actualizado':'Repuesto agregado');return false;
    }
    const type=formType, beforeExpenseIds=new Set(db.expenses.map(x=>x.id)), editingId=typeof currentEditId==='undefined'?null:currentEditId;
    if(type==='expense'&&field('stockItemId')?.value&&(!Number.isInteger(Number(field('stockQty')?.value))||Number(field('stockQty')?.value)<1)){
      event.preventDefault();toast('Ingresá una cantidad entera mayor a cero para sumar al stock.');return false;
    }
    let expenseSnapshot=null,expenseOldStockItems=[];
    if(type==='quote'){
      event.preventDefault();
      if(!field('client')?.value){toast('Seleccioná un cliente para el presupuesto.');return false;}
      const title=String(field('title')?.value||'').trim();if(!title){toast('Ingresá el título del trabajo presupuestado.');return false;}
      const materialItems=[];
      for(const row of form.querySelectorAll('#quoteMaterialRows .quote-material-row')){
        const description=row.querySelector('[data-quote-material-description]').value.trim(),quantityText=row.querySelector('[data-quote-material-quantity]').value,costText=row.querySelector('[data-quote-material-cost]').value,blank=!description&&!costText&&(!quantityText||quantityText==='1');
        if(blank)continue;
        const quantity=Number(quantityText),unitCost=Number(costText);
        if(!description||!Number.isInteger(quantity)||quantity<1||costText===''||!Number.isFinite(unitCost)||unitCost<0){toast('Completá descripción, cantidad entera y costo de cada material.');return false;}
        materialItems.push({description,quantity,unitCost,lineTotal:quantity*unitCost});
      }
      const stockItems=[];
      for(const row of form.querySelectorAll('#quoteStockRows .quote-stock-row')){
        const itemId=row.querySelector('[data-quote-stock-select]').value,rawPrice=row.querySelector('[data-quote-stock-price]').value;
        if(!itemId&&!rawPrice)continue;
        const item=db.stockItems.find(candidate=>candidate.id===itemId),unitPrice=Number(rawPrice);
        if(!item||rawPrice===''||!Number.isFinite(unitPrice)||unitPrice<0||stockItems.some(selected=>selected.itemId===itemId)){toast('Seleccioná un repuesto del stock y verificá su precio. No se puede repetir la misma unidad.');return false;}
        stockItems.push({itemId:item.id,code:item.code,name:item.name,observation:item.observation||'',quantity:1,unitCost:unitPrice,unitPrice,purchaseCost:Number(item.unitCost||0),lineTotal:unitPrice});
      }
      const quoteDate=dateToISO(field('date')?.value||'');if(!quoteDate){toast('Ingresá la fecha del presupuesto en formato dd/mm/yyyy.');return false;}
      const rawValid=field('valid')?.value||'',valid=rawValid?dateToISO(rawValid):'';if(rawValid&&!valid){toast('La fecha de validez debe tener formato dd/mm/yyyy.');return false;}
      const incoming=Object.fromEntries(new FormData(form)),laborAmount=Number(incoming.amount||0);
      if(!Number.isFinite(laborAmount)||laborAmount<0){toast('Ingresá un costo válido de mano de obra.');return false;}
      const materialAmount=materialItems.reduce((sum,item)=>sum+item.lineTotal,0)+stockItems.reduce((sum,item)=>sum+item.lineTotal,0),total=laborAmount+materialAmount;
      const materialDetails=[...materialItems.map(item=>`${item.quantity} × ${item.description}: ${money(item.lineTotal)}`),...stockItems.map(item=>`1 × ${item.name}: ${money(item.lineTotal)}`)];
      const detail=[`Mano de obra: ${money(laborAmount)}`,...(materialDetails.length?['Materiales:',...materialDetails]:[])].join('\n');
      const quote=editingId?db.quotes.find(item=>item.id===editingId):null;
      const saved={...(quote||{}),...incoming,title,date:quoteDate,valid,laborAmount,materialItems,stockItems,materialAmount,amount:total,detail,extra:String(incoming.extra||'').trim()};
      if(quote)Object.assign(quote,saved);else{saved.id=crypto.randomUUID();db.quotes.push(saved);}
      form.dataset.stockSubmitBusy='1';save();closeModal();form.reset();currentEditId=null;toast(quote?'Presupuesto actualizado':'Presupuesto guardado');setTimeout(()=>{delete form.dataset.stockSubmitBusy;},0);return false;
    }
    if(type==='job') {
      event.preventDefault();
      if(!field('client')?.value){toast('Seleccioná un cliente');return false;}
      const job=editingId?db.jobs.find(j=>j.id===editingId):null;
      const materialItems=[];
      for(const row of form.querySelectorAll('#jobMaterialRows .job-material-row')){
        const description=row.querySelector('[data-material-description]').value.trim();
        const quantityText=row.querySelector('[data-material-quantity]').value;
        const costText=row.querySelector('[data-material-unit-cost]').value;
        const blank=!description&&!costText&&(!quantityText||quantityText==='1');
        if(blank)continue;
        const quantity=Number(quantityText),unitCost=Number(costText);
        if(!description||!Number.isInteger(quantity)||quantity<1||costText===''||!Number.isFinite(unitCost)||unitCost<0){toast('Completá descripción, cantidad entera y costo de cada renglón de material.');return false;}
        materialItems.push({description,quantity,unitCost,purchaseCost:unitCost,lineTotal:quantity*unitCost});
      }
      const stockUsedItems=[];
      for(const row of form.querySelectorAll('#jobStockRows .job-stock-row')){
        const itemId=row.querySelector('[data-stock-select]').value,rawPrice=row.querySelector('[data-stock-price]').value;
        if(!itemId&&!rawPrice)continue;
        const item=db.stockItems.find(candidate=>candidate.id===itemId),unitPrice=Number(rawPrice),alreadyUsed=(job?.stockUsedItems||[]).some(line=>line.itemId===itemId);
        if(!item||rawPrice===''||!Number.isFinite(unitPrice)||unitPrice<0||stockUsedItems.some(line=>line.itemId===itemId)){toast('Seleccioná un repuesto disponible y verificá el precio. No se puede repetir la misma unidad.');return false;}
        if(qty(item)<1&&!alreadyUsed){toast(`El repuesto ${item.code} · ${item.name} ya no está disponible en stock.`);return false;}
        stockUsedItems.push({itemId:item.id,code:item.code,name:item.name,observation:item.observation||'',quantity:1,unitPrice,unitCost:unitPrice,purchaseCost:Number(item.unitCost||0),lineTotal:unitPrice});
      }
      const rawDate=field('date')?.value||'',workDate=dateToISO(rawDate);
      if(!workDate){toast('Ingresá la fecha del trabajo en formato dd/mm/yyyy.');return false;}
      const rawRequestDate=field('requestDate')?.value||'',requestDate=rawRequestDate?dateToISO(rawRequestDate):null;
      if(rawRequestDate&&!requestDate){toast('La fecha de solicitud debe tener formato dd/mm/yyyy.');return false;}
      const rawRealizedDate=field('realizedDate')?.value||'',enteredRealizedDate=rawRealizedDate?dateToISO(rawRealizedDate):null;
      if(rawRealizedDate&&!enteredRealizedDate){toast('La fecha de realización debe tener formato dd/mm/yyyy.');return false;}
      const incoming=Object.fromEntries(new FormData(form));
      const laborAmount=Number(incoming.amount||0),materialsAmount=materialItems.reduce((sum,item)=>sum+item.lineTotal,0)+stockUsedItems.reduce((sum,item)=>sum+item.lineTotal,0),total=laborAmount+materialsAmount;
      const status=incoming.status||'Agendado';
      const payments=[];
      for(const row of form.querySelectorAll('#jobPaymentRows .job-payment-row')){
        const rawAmount=row.querySelector('[data-payment-amount]').value.trim(),rawPayDate=row.querySelector('[data-payment-date]').value.trim();
        if(!rawAmount)continue;
        const payDate=dateToISO(rawPayDate),payAmount=Number(rawAmount);
        if(!payDate||!rawAmount||!Number.isFinite(payAmount)||payAmount<=0){toast('Cada cobro debe tener una fecha válida y un monto mayor que cero.');return false;}
        payments.push({date:payDate,amount:payAmount});
      }
      let paidAmount=payments.reduce((sum,payment)=>sum+payment.amount,0);
      if(status==='Pagado'&&paidAmount<total){const remainder=total-paidAmount;if(total<=0){toast('Ingresá un importe antes de marcar el trabajo como pagado.');return false;}payments.push({date:iso(),amount:remainder});paidAmount=total;}
      if(paidAmount>total){toast('El importe cobrado no puede superar el total del trabajo.');return false;}
      const realizedDate=enteredRealizedDate||(['Completado','Pendiente de cobro','Pagado'].includes(status)?workDate:null);
      const f={...(job||{}),...incoming,requestDate,realizedDate,date:workDate,laborAmount,materialItems,stockUsedItems,materialAmount:materialsAmount,amount:total,paidAmount,warrantyMonths:Number(incoming.warrantyMonths||0)};
      if(!f.title)f.title=f.description?.slice(0,60)||'Trabajo realizado';
      f.paid=total>0&&paidAmount>=total;
      if(f.paid)f.status='Pagado';
      f.payments=payments;
      delete f.paymentDate;delete f.partsUsed;
      if(job)Object.assign(job,f);else{f.id=crypto.randomUUID();db.jobs.push(f);}
      const consumesStock=['En curso','Completado','Pendiente de cobro','Pagado'].includes(f.status);
      for(const prior of job?.stockUsedItems||[]){const wasConsumed=db.stockMoves.some(move=>move.type==='usage'&&move.referenceId===job.id&&move.itemId===prior.itemId),stock=db.stockItems.find(item=>item.id===prior.itemId);if(wasConsumed&&stock){stock.quantity=qty(stock)+1;stock.active=true;}}
      db.stockMoves=db.stockMoves.filter(move=>!(move.type==='usage'&&move.referenceId===f.id));
      if(consumesStock)for(const used of stockUsedItems){const stock=db.stockItems.find(item=>item.id===used.itemId);if(!stock||qty(stock)<1){toast('Un repuesto dejó de estar disponible; no se pudo guardar el trabajo.');return false;}stock.quantity=qty(stock)-1;if(qty(stock)<1)stock.active=false;db.stockMoves.push({id:crypto.randomUUID(),type:'usage',referenceId:f.id,itemId:stock.id,quantity:-1,unitCost:Number(stock.unitCost||0),date:f.realizedDate||f.date});}
      const equipment=db.equipment.find(x=>x.id===f.equipment);if(equipment&&f.realizedDate)equipment.last=f.realizedDate;
      const quoteId=field('quoteId')?.value;if(quoteId){const quote=db.quotes.find(q=>q.id===quoteId);if(quote)quote.jobId=f.id;}
      form.dataset.stockSubmitBusy='1';save();closeModal();form.reset();currentEditId=null;toast(job?'Cambios guardados':'Trabajo guardado');
      setTimeout(()=>{delete form.dataset.stockSubmitBusy;},0);
      return false;
    }    if(type==='expense') {
      for(const input of form.querySelectorAll('input[data-date-text="1"]')){
        const raw=input.value.trim();if(!raw)continue;const parsed=dateToISO(raw);
        if(!parsed){event.preventDefault();toast('Ingresá todas las fechas con el formato dd/mm/yyyy.');return false;}
        input.value=parsed;
      }
      const oldId=editingId, old=oldId?db.expenses.find(x=>x.id===oldId):null;
      expenseSnapshot={oldId,jobRef:field('jobRef')?.value||'',stockItemId:field('stockItemId')?.value||'',stockQty:Number(field('stockQty')?.value||0)};
      if(expenseSnapshot.stockItemId&&!db.stockItems.some(x=>x.id===expenseSnapshot.stockItemId)){event.preventDefault();toast('El repuesto seleccionado ya no está disponible. Actualizá la pantalla y volvé a elegirlo.');return false;}
      if(old?.stockItemsCreated?.length){if(old.stockItemsCreated.some(stockId=>db.stockMoves.some(move=>move.type==='usage'&&move.itemId===stockId))){event.preventDefault();toast('No se puede modificar esta compra porque uno de sus repuestos ya fue usado en un trabajo.');return false;}expenseOldStockItems=old.stockItemsCreated.slice();}
    }
    form.dataset.stockSubmitBusy='1';
    const result=originalSubmit.call(this,event);
    if(type==='expense') {
      const created=db.expenses.find(x=>!beforeExpenseIds.has(x.id));const expense=expenseSnapshot.oldId?db.expenses.find(x=>x.id===expenseSnapshot.oldId):created;
      if(expense){if(expenseSnapshot.stockItemId){const template=db.stockItems.find(x=>x.id===expenseSnapshot.stockItemId),quantity=expenseSnapshot.stockQty;if(!template){toast('No se encontró el repuesto seleccionado; revisá el stock y volvé a guardar.');return false;}if(quantity>0){if(!Number.isInteger(quantity)||quantity<1){toast('La compra debe tener una cantidad entera mayor que cero.');return false;}const cost=Number(expense.amount||0)/quantity,created=[];for(let n=0;n<quantity;n++){const code=window.suggestedStockCode();if(!code){toast('No quedan códigos numéricos disponibles (máximo 99999).');return false;}const newItem={...template,id:crypto.randomUUID(),code,quantity:1,unitCost:cost,active:true};db.stockItems.push(newItem);created.push(newItem.id);db.stockMoves.push({id:crypto.randomUUID(),type:'purchase',referenceId:expense.id,itemId:newItem.id,quantity:1,unitCost:cost,date:expense.date});}expense.stockItemId=template.id;expense.stockQty=quantity;expense.stockUnitCost=cost;expense.stockItemsCreated=created;}}
        else{expense.stockItemsCreated=[];delete expense.stockItemId;expense.stockQty=0;}
        if(expenseOldStockItems.length){db.stockItems=db.stockItems.filter(item=>!expenseOldStockItems.includes(item.id));db.stockMoves=db.stockMoves.filter(move=>!expenseOldStockItems.includes(move.itemId));}
        expense.jobRef=expenseSnapshot.jobRef;db.stockMoves=db.stockMoves.filter(move=>move.type!=='purchase'||move.referenceId!==expense.id||expense.stockItemsCreated?.includes(move.itemId));save();}
    }
    setTimeout(()=>{delete form.dataset.stockSubmitBusy;},0);
    return result;
  };
  window.deleteStockItem=function(id){
    const item=db.stockItems.find(entry=>entry.id===id);if(!item)return;
    const orphanMoves=db.stockMoves.filter(move=>move.itemId===id&&((move.type==='usage'&&!db.jobs.some(job=>job.id===move.referenceId))||(move.type==='purchase'&&!db.expenses.some(expense=>expense.id===move.referenceId))));
    if(orphanMoves.length){db.stockMoves=db.stockMoves.filter(move=>!orphanMoves.includes(move));save();}
    const linkedJobs=db.jobs.filter(job=>(job.stockUsedItems||[]).some(line=>line.itemId===id)||db.stockMoves.some(move=>move.type==='usage'&&move.itemId===id&&move.referenceId===job.id));
    const linkedExpenses=db.expenses.filter(expense=>expense.stockItemId===id||(expense.stockItemsCreated||[]).includes(id)||db.stockMoves.some(move=>move.type==='purchase'&&move.itemId===id&&move.referenceId===expense.id));
    if(linkedJobs.length||linkedExpenses.length){window.viewStockHistory(id);toast(`Tiene ${linkedJobs.length} trabajo(s) y ${linkedExpenses.length} compra(s) asociados. Revisá Movimientos o usá Dar de baja para conservar el historial.`);return;}
    if(confirm(`¿Eliminar definitivamente ${item.code||''} · ${item.name}?`)){db.stockMoves=db.stockMoves.filter(move=>move.itemId!==id);db.stockItems=db.stockItems.filter(entry=>entry.id!==id);save();renderStock();}
  };
  const oldDelete=window.deleteItem;
  window.deleteItem=function(type,id){if(type==='expenses'){const e=db.expenses.find(x=>x.id===id);if(e?.stockItemsCreated?.length){if(e.stockItemsCreated.some(stockId=>db.stockMoves.some(move=>move.type==='usage'&&move.itemId===stockId))){toast('No se puede eliminar esta compra porque uno de sus repuestos ya fue usado.');return;}db.stockItems=db.stockItems.filter(item=>!e.stockItemsCreated.includes(item.id));}db.stockMoves=db.stockMoves.filter(m=>!(m.type==='purchase'&&m.referenceId===id));}if(type==='jobs'){const job=db.jobs.find(entry=>entry.id===id),moves=db.stockMoves.filter(move=>move.type==='usage'&&move.referenceId===id),movedIds=new Set(moves.map(move=>move.itemId));for(const move of moves){const item=db.stockItems.find(stock=>stock.id===move.itemId);if(item){item.quantity=qty(item)+1;item.active=true;}}for(const line of job?.stockUsedItems||[]){if(movedIds.has(line.itemId))continue;const item=db.stockItems.find(stock=>stock.id===line.itemId);if(item){item.quantity=qty(item)+1;item.active=true;}}db.stockMoves=db.stockMoves.filter(move=>!(move.type==='usage'&&move.referenceId===id));}oldDelete(type,id);save();renderStock();};
  const baseSetStatus=window.setStatus;
  window.setStatus=function(id,status){const job=db.jobs.find(item=>item.id===id);if(!job)return;const hasUsage=db.stockMoves.some(move=>move.type==='usage'&&move.referenceId===id),willUse=['En curso','Completado','Pendiente de cobro','Pagado'].includes(status);if(willUse&&!hasUsage&&(job.stockUsedItems||[]).some(line=>{const item=db.stockItems.find(stock=>stock.id===line.itemId);return !item||qty(item)<1;})){toast('Uno de los repuestos del trabajo ya no está disponible. Editá el registro y elegí otra unidad.');renderJobs();return;}baseSetStatus(id,status);if(willUse&&!hasUsage){for(const line of job.stockUsedItems||[]){const item=db.stockItems.find(stock=>stock.id===line.itemId);if(item){item.quantity=qty(item)-1;if(qty(item)<1)item.active=false;db.stockMoves.push({id:crypto.randomUUID(),type:'usage',referenceId:id,itemId:item.id,quantity:-1,unitCost:Number(item.unitCost||0),date:job.realizedDate||job.date});}}}else if(!willUse&&hasUsage){for(const move of db.stockMoves.filter(entry=>entry.type==='usage'&&entry.referenceId===id)){const item=db.stockItems.find(stock=>stock.id===move.itemId);if(item){item.quantity=qty(item)+1;item.active=true;}}db.stockMoves=db.stockMoves.filter(move=>!(move.type==='usage'&&move.referenceId===id));}save();renderStock();};
  const priorRenderAll=window.renderAll;
  window.renderAll=function(){const migrated=window.normalizeIndividualStock()||migrateLegacyWorkMaterials();priorRenderAll();renderStock();if(migrated)window.queueCloudSave?.();};
  const completedStatuses=new Set(['Completado','Pendiente de cobro','Pagado']);
  const laborAmountForJob=j=>Number(j.laborAmount??Math.max(0,Number(j.amount||0)-(Array.isArray(j.materialItems)?j.materialItems.reduce((sum,item)=>sum+Number(item.quantity||0)*Number(item.unitCost||0),0):0)));
  const laborShareForPayment=(job,payment)=>{const total=Number(job.amount||0),labor=laborAmountForJob(job);return completedStatuses.has(job.status)&&total>0?Math.min(labor,Number(payment.amount||0)*labor/total):0;};
  const priorRenderHome=window.renderHome;
  window.renderHome=function(){
    priorRenderHome();
    const month=iso().slice(0,7),received=db.jobs.flatMap(j=>paymentsFor(j)).filter(payment=>payment.date?.startsWith(month)).reduce((sum,payment)=>sum+Number(payment.amount||0),0);
    const gain=db.jobs.reduce((sum,job)=>sum+paymentsFor(job).filter(payment=>payment.date?.startsWith(month)).reduce((subtotal,payment)=>subtotal+laborShareForPayment(job,payment),0),0);
    const incomeTarget=document.getElementById('mIncome');if(incomeTarget)incomeTarget.textContent=money(received);
    const gainTarget=document.getElementById('mProfit');if(gainTarget)gainTarget.textContent=money(gain);
    const expenseTarget=document.getElementById('mExpense');if(expenseTarget)expenseTarget.textContent=money(db.expenses.filter(e=>e.date?.startsWith(month)).reduce((sum,e)=>sum+Number(e.amount||0),0));
    const pending=db.jobs.filter(j=>{const total=Number(j.amount||0),paid=Number(j.paidAmount??(j.paid?total:0));return !['Completado','Pagado'].includes(j.status)&&!(total>0&&paid>=total);});
    const target=document.getElementById('mPending');if(target)target.textContent=pending.length;
  };
  const priorRenderFinance=window.renderFinance;
  window.renderFinance=function(){
    const month=document.getElementById('monthSelect').value||iso().slice(0,7);
    const workDate=j=>j.realizedDate||j.date;
    const performedJobs=db.jobs.filter(j=>workDate(j)?.startsWith(month)&&completedStatuses.has(j.status));
    const cashPayments=db.jobs.flatMap(j=>paymentsFor(j).filter(p=>p.date?.startsWith(month)).map(p=>({job:j,p})));
    const cashReceived=cashPayments.reduce((sum,x)=>sum+Number(x.p.amount||0),0);
    const profit=cashPayments.reduce((sum,{job,p})=>sum+laborShareForPayment(job,p),0);
    const isMaterialExpense=e=>['Materiales','Repuestos'].includes(e.category);
    const materials=performedJobs.reduce((sum,j)=>sum+(Array.isArray(j.materialItems)?j.materialItems:[]).reduce((subtotal,item)=>subtotal+Number(item.quantity||0)*Number(item.purchaseCost??item.unitCost??0),0)+(j.stockUsedItems||[]).reduce((subtotal,item)=>subtotal+Number(item.purchaseCost||0),0),0);
    const generalExpenses=db.expenses.filter(e=>e.date?.startsWith(month)&&!e.stockItemId&&!isMaterialExpense(e));
    const general=generalExpenses.reduce((sum,e)=>sum+Number(e.amount||0),0);
    const materialPurchases=db.expenses.filter(e=>e.date?.startsWith(month)&&(e.stockItemId||isMaterialExpense(e)));
    const purchaseTotal=materialPurchases.reduce((sum,e)=>sum+Number(e.amount||0),0);
    const setText=(id,value)=>{const el=document.getElementById(id);if(el)el.textContent=value;};
    setText('finNet',money(profit));
    setText('finIncome',money(cashReceived));setText('finIncomeCount',`${cashPayments.length} cobros recibidos`);
    setText('finMaterials',money(materials));setText('finMaterialsCount',`${performedJobs.reduce((sum,j)=>sum+(Array.isArray(j.materialItems)?j.materialItems.length:0)+(j.stockUsedItems||[]).length,0)} renglones en trabajos realizados`);
    setText('finExpense',money(general));setText('finExpenseCount',`${generalExpenses.length} gastos generales`);
    setText('finStockPurchases',money(purchaseTotal));setText('finStockPurchasesCount',`${materialPurchases.length} compras; desembolso separado del consumo`);
    const movements=[
      ...cashPayments.map(({job,p})=>({date:p.date,type:'Ingreso cobrado',detail:job.title||job.description||'Trabajo',who:clientName(job.client),amount:Number(p.amount||0),gain:laborShareForPayment(job,p)})),
      ...db.expenses.filter(e=>e.date?.startsWith(month)).map(e=>{const linked=e.jobRef?db.jobs.find(j=>j.id===e.jobRef):null;return {date:e.date,type:e.stockItemId||isMaterialExpense(e)?'Compra de material / stock':'Gasto general',detail:e.detail+(linked?` · Trabajo: ${linked.title||'Trabajo'}`:''),who:e.category,amount:-Number(e.amount||0),gain:0,id:e.id};})
    ].sort((a,b)=>(b.date||'').localeCompare(a.date||''));
    const table=document.getElementById('financeTable');
    if(table)table.innerHTML=movements.length?movements.map(row=>`<tr><td>${dateFmt(row.date)}</td><td><span class="badge ${row.amount<0?'pending':'done'}">${esc(row.type)}</span></td><td>${esc(row.detail)}</td><td>${esc(row.who)}</td><td style="color:${row.amount<0?'var(--red)':'var(--green)'};font-weight:700">${money(row.amount)}</td><td>${row.gain>0?money(row.gain):'—'}</td><td>${row.id?`<button class="btn" style="padding:6px 9px" onclick="openForm('expense','${row.id}')">Editar</button> <button class="btn" style="padding:6px 9px" onclick="deleteItem('expenses','${row.id}')">Eliminar</button>`:''}</td></tr>`).join(''):'<tr><td colspan="7" class="empty">No hay movimientos para este mes.</td></tr>';
  };  window.exportCSV=function(){
    window.renderFinance();
    const month=document.getElementById('monthSelect').value||iso().slice(0,7);
    const summary=[
      ['Ganancia cobrada (componente de mano de obra)',document.getElementById('finNet')?.textContent||''],
      ['Ingresos cobrados',document.getElementById('finIncome')?.textContent||''],
      ['Costo de materiales consumidos',document.getElementById('finMaterials')?.textContent||''],
      ['Gastos generales',document.getElementById('finExpense')?.textContent||''],
      ['Compras de materiales o stock (desembolso)',document.getElementById('finStockPurchases')?.textContent||'']
    ];
    const payments=db.jobs.flatMap(j=>paymentsFor(j).filter(p=>p.date?.startsWith(month)).map(p=>{const total=Number(j.amount||0),labor=Number(j.laborAmount??Math.max(0,total-(Array.isArray(j.materialItems)?j.materialItems.reduce((sum,item)=>sum+Number(item.quantity||0)*Number(item.unitCost||0),0):0))),gain=['Completado','Pendiente de cobro','Pagado'].includes(j.status)&&total>0?Math.min(labor,Number(p.amount||0)*labor/total):0;return [p.date,'Ingreso cobrado',j.title||j.description,clientName(j.client),Number(p.amount||0),gain];}));
    const expenseRows=db.expenses.filter(e=>e.date?.startsWith(month)).map(e=>[e.date,e.stockItemId||['Materiales','Repuestos'].includes(e.category)?'Compra de material/stock':'Gasto general',e.detail,e.category,-Number(e.amount||0),0]);
    const rows=[['Resumen económico',month],...summary,[''],['Movimientos de dinero',month],['Fecha','Tipo','Detalle','Cliente / categoría','Importe','Ganancia'],...payments,...expenseRows];
    const csv=rows.map(r=>r.map(x=>'"'+String(x??'').replaceAll('"','""')+'"').join(',')).join('\n');
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));a.download=`NP-resultado-${month}.csv`;a.click();URL.revokeObjectURL(a.href);
  };
  if(window.normalizeIndividualStock()||migrateLegacyWorkMaterials()){save();window.queueCloudSave?.();}
  renderStock();
  window.renderHome();window.renderFinance();
})();
