(function () {
  'use strict';
  var rows = [];
  var region = document.getElementById('region-filter');
  var segment = document.getElementById('segment-filter');

  function el(tag, text, className) {
    var node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function unique(key) {
    return rows.map(function (r) { return r[key]; }).filter(function (v, i, all) { return all.indexOf(v) === i; });
  }

  function visible() {
    return rows.filter(function (r) {
      return (!region.value || r.Region === region.value) && (!segment.value || r.Segment === segment.value);
    });
  }

  function renderTable(data) {
    var totals = {};
    data.forEach(function (r) {
      var t = totals[r.Customer] || (totals[r.Customer] = { row: r, revenue: 0 });
      t.revenue += r.Revenue;
    });
    var body = document.getElementById('customer-rows');
    body.textContent = '';
    Object.keys(totals).sort(function (a, b) { return totals[b].revenue - totals[a].revenue; }).slice(0, 6).forEach(function (name) {
      var t = totals[name];
      var tr = el('tr');
      [name, t.row.Region, t.row.Segment, '$' + t.revenue.toLocaleString('en-US')].forEach(function (v) { tr.appendChild(el('td', v)); });
      var status = el('td');
      status.appendChild(el('span', t.row.Status, t.row.Status === 'At risk' ? 'badge risk' : 'badge'));
      tr.appendChild(status);
      body.appendChild(tr);
    });
  }

  function renderChart(data) {
    var months = unique('Month');
    var sums = months.map(function (m) {
      return data.reduce(function (s, r) { return s + (r.Month === m ? r.Revenue : 0); }, 0);
    });
    var max = Math.max.apply(null, sums) || 1;
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + months.length * 60 + ' 120');
    svg.setAttribute('preserveAspectRatio', 'none');
    months.forEach(function (m, i) {
      var bar = document.createElementNS(ns, 'rect');
      var h = (sums[i] / max) * 100;
      bar.setAttribute('x', String(i * 60 + 10));
      bar.setAttribute('y', String(104 - h));
      bar.setAttribute('width', '40');
      bar.setAttribute('height', String(h));
      bar.style.fill = 'var(--chart-color)';
      svg.appendChild(bar);
      var label = document.createElementNS(ns, 'text');
      label.setAttribute('x', String(i * 60 + 30));
      label.setAttribute('y', '117');
      label.setAttribute('text-anchor', 'middle');
      label.setAttribute('font-size', '10');
      label.textContent = m;
      svg.appendChild(label);
    });
    var box = document.getElementById('trend-chart');
    box.textContent = '';
    box.appendChild(svg);
  }

  function render() {
    renderTable(visible());
    renderChart(visible());
  }

  tableau.extensions.initializeAsync()
    .then(function () { return tableau.extensions.workbook.getAllDataSourcesAsync(); })
    .then(function (list) {
      return list[0].queryAsync({ fields: ['Customer', 'Region', 'Segment', 'Month', 'Status']
        .map(function (f) { return { fieldCaption: f }; })
        .concat([{ fieldCaption: 'Revenue', function: 'SUM' }]) });
    })
    .then(function (result) {
      rows = result.data.map(function (r) {
        r.Revenue = r.Revenue !== undefined ? r.Revenue : r['SUM(Revenue)'];
        return r;
      });
      unique('Region').forEach(function (v) { region.appendChild(el('option', v)); });
      unique('Segment').forEach(function (v) { segment.appendChild(el('option', v)); });
      region.onchange = segment.onchange = render;
      render();
    })
    .catch(function (err) {
      document.getElementById('summary-text').textContent = 'Live query unavailable: ' + err.message;
    });
})();
