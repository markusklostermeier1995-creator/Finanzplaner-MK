
function updateFixkostenMonthlyDisplay() {
  const totals = getFixkostenTotal();
  document.getElementById('monatlicheRuckstellung').textContent = formatNum(totals.jahresmonatlich);
  document.getElementById('monatlicheMonatsausgaben').textContent = formatNum(totals.monatsausgaben);
  document.getElementById('gesamteFixkosten').textContent = formatNum(totals.total);
  
  // v4.1.1 BUGFIX: Sammle tatsächliche Fixkosten-Kategorien statt BUDGET-Kategorien zu nutzen
  if (!allData.users[currentUser].fixkosten) allData.users[currentUser].fixkosten = {};
  const fixkosten = serienActive('fixkosten');
  
  // Gruppiere nach tatsächlichen Kategorien UND nach Type
  const groupedByCategory = {};
  fixkosten.forEach(item => {
    const category = serieKatName(item) || '-- Keine Kategorie --';
    if (!groupedByCategory[category]) {
      groupedByCategory[category] = { jahresausgabe: 0, monatsausgabe: 0 };
    }
    const betrag = parseFloat(item.betrag) || 0;
    if (item.type === 'jahresausgabe') {
      groupedByCategory[category].jahresausgabe += betrag;
    } else if (item.type === 'monatsausgabe') {
      groupedByCategory[category].monatsausgabe += betrag;
    }
  });
  
  // Sortiere Kategorien alphabetisch
  const sortedCategories = Object.keys(groupedByCategory).sort();
  
  let displayHtml = '';
  sortedCategories.forEach(catName => {
    const categoryData = groupedByCategory[catName];
    const jahresmonatlich = Math.round((categoryData.jahresausgabe / 12) * 100) / 100;
    const monthly = jahresmonatlich + categoryData.monatsausgabe;
    
    if (monthly > 0) {
      displayHtml += `<div class="subcategory-box"><label class="subcat-label">${catName}</label><div style="font-size: 14px; font-weight: 600; color: #3B82F6;">€${formatNum(monthly)}</div></div>`;
    }
  });
  
  const container = document.getElementById('fixkostenMonthlyPerCategory');
  if (container) {
    if (displayHtml) {
      container.innerHTML = `<div class="subcategory-grid">${displayHtml}</div>`;
    } else {
      container.innerHTML = '<p style="font-size: 12px; color: #999;">Keine Fixkosten eingetragen</p>';
    }
  }
  
  waitForChartJS(() => renderFixkostenChart());
}

function updateSparkontenMonthlyDisplay() {
  const totals = getSparkontenTotal();
  // v4.6.9.1: totalAll nutzen — zeigt ALLE Sparkonten unabhängig vom Tag
  document.getElementById('monatlicheRuckstellungSparkonten').textContent = formatNum(totals.jahresmonatlichAll);
  document.getElementById('monatlicheMonatsausgabenSparkonten').textContent = formatNum(totals.monatsausgabenAll);
  document.getElementById('gesamteSparkonten').textContent = formatNum(totals.totalAll);
  
  // v4.1.1 BUGFIX: Sammle tatsächliche Sparkonten-Kategorien statt BUDGET-Kategorien zu nutzen
  if (!allData.users[currentUser].sparkonten) allData.users[currentUser].sparkonten = {};
  const sparkonten = serienActive('sparkonten');
  
  // Gruppiere nach tatsächlichen Kategorien UND nach Type
  const groupedByCategory = {};
  sparkonten.forEach(item => {
    const category = serieKatName(item) || '-- Keine Kategorie --';
    if (!groupedByCategory[category]) {
      groupedByCategory[category] = { jahresausgabe: 0, monatsausgabe: 0 };
    }
    const betrag = parseFloat(item.betrag) || 0;
    if (item.type === 'jahresausgabe') {
      groupedByCategory[category].jahresausgabe += betrag;
    } else if (item.type === 'monatsausgabe') {
      groupedByCategory[category].monatsausgabe += betrag;
    }
  });
  
  // Sortiere Kategorien alphabetisch
  const sortedCategories = Object.keys(groupedByCategory).sort();
  
  let displayHtml = '';
  sortedCategories.forEach(catName => {
    const categoryData = groupedByCategory[catName];
    const jahresmonatlich = Math.round((categoryData.jahresausgabe / 12) * 100) / 100;
    const monthly = jahresmonatlich + categoryData.monatsausgabe;
    
    if (monthly > 0) {
      displayHtml += `<div class="subcategory-box"><label class="subcat-label">${catName}</label><div style="font-size: 14px; font-weight: 600; color: #16a34a;">€${formatNum(monthly)}</div></div>`;
    }
  });
  
  const container = document.getElementById('sparkontenMonthlyPerCategory');
  if (container) {
    if (displayHtml) {
      container.innerHTML = `<div class="subcategory-grid">${displayHtml}</div>`;
    } else {
      container.innerHTML = '<p style="font-size: 12px; color: #999;">Keine Sparkonten eingetragen</p>';
    }
  }
  
  // renderSparkontenChart() wird in renderSparkontenChart() aufgerufen
  waitForChartJS(() => renderSparkontenChart());
}

// v5.0.2: Diagramme nur zeichnen, wenn ihr Tab offen ist. Beim Öffnen zeichnet switchTab sie ohnehin neu,
// die geleerte Zwischenablage sorgt dafür, dass dann mit dem aktuellen Stand gerechnet wird.
function diagrammSichtbar(tabId, cache) {
  if (document.getElementById(tabId).classList.contains('active')) return true;
  cache.data = null;
  return false;
}

function renderSparkontenChart() {
  try {
    // Prüfe ob Chart.js geladen ist
    if (typeof Chart === 'undefined') {
      console.warn('Chart.js not loaded yet, skipping charts');
      return;
    }
    
    if (!diagrammSichtbar('tab2', sparkontenChartCache)) return;
    
    // v4.2.0: Nutze precomputed data statt neu zu berechnen!
    const chartData = precomputeSparkontenChartData();
    
    if (!chartData) {
      document.getElementById('sparkontenChartLegendJahres').innerHTML = '<p style="color: #999;">Noch keine Sparkonten eingegeben</p>';
      document.getElementById('sparkontenChartLegendMonats').innerHTML = '<p style="color: #999;">Noch keine Sparkonten eingegeben</p>';
      document.getElementById('sparkontenChartLegendGesamt').innerHTML = '<p style="color: #999;">Noch keine Sparkonten eingegeben</p>';
      return;
    }

    const colors = [
      '#16a34a', '#22c55e', '#4ade80', '#86efac', '#bbf7d0', '#d1fae5',
      '#10b981', '#059669', '#047857', '#065f46', '#0d9488', '#14b8a6'
    ];

    // v4.2.0: Nutze die VORBERECHNETEN Daten statt neu zu berechnen!
    if (chartData.jahresLabels.length > 0) {
      createFixkostenChart('sparkontenChartJahres', chartData.jahresLabels, chartData.jahresValues, colors, chartData.jahresTotal);
    } else {
      document.getElementById('sparkontenChartLegendJahres').innerHTML = '<p style="color: #999; text-align: center;">Keine Jahresausgaben</p>';
    }
    
    if (chartData.monatsLabels.length > 0) {
      createFixkostenChart('sparkontenChartMonats', chartData.monatsLabels, chartData.monatsValues, colors, chartData.monatsTotal);
    } else {
      document.getElementById('sparkontenChartLegendMonats').innerHTML = '<p style="color: #999; text-align: center;">Keine Monatsausgaben</p>';
    }

    // Render Gesamtsparkontenverteilung
    if (chartData.gesamtLabels.length > 0) {
      createFixkostenChart('sparkontenChartGesamt', chartData.gesamtLabels, chartData.gesamtValues, colors, chartData.gesamtTotal);
    }

    // ✨ v4.0.7.7.5: Render Fullscreen Charts (NEU!)
    if (isSparkontenChartFullscreen && chartData.jahresLabels.length > 0) {
      createFixkostenChart('sparkontenChartJahresFullscreen', chartData.jahresLabels, chartData.jahresValues, colors, chartData.jahresTotal);
    }
    
    if (isSparkontenChartFullscreen && chartData.monatsLabels.length > 0) {
      createFixkostenChart('sparkontenChartMonatsFullscreen', chartData.monatsLabels, chartData.monatsValues, colors, chartData.monatsTotal);
    }

    if (isSparkontenChartFullscreen && chartData.gesamtLabels.length > 0) {
      createFixkostenChart('sparkontenChartGesamtFullscreen', chartData.gesamtLabels, chartData.gesamtValues, colors, chartData.gesamtTotal);
    }

    // Update Legenden
    let jahreslHtml = createLegendHtml(chartData.jahresLabels, chartData.jahresValues, colors, chartData.jahresTotal);
    let monatsHtml = createLegendHtml(chartData.monatsLabels, chartData.monatsValues, colors, chartData.monatsTotal);
    let gesamtHtml = createLegendHtmlGesamt(chartData.gesamtLabels, chartData.gesamtValues, colors, chartData.gesamtTotal);
    
    document.getElementById('sparkontenChartLegendJahres').innerHTML = jahreslHtml;
    document.getElementById('sparkontenChartLegendMonats').innerHTML = monatsHtml;
    document.getElementById('sparkontenChartLegendGesamt').innerHTML = gesamtHtml;

    // Update fullscreen legends
    document.getElementById('sparkontenChartLegendJahresFullscreen').innerHTML = jahreslHtml;
    document.getElementById('sparkontenChartLegendMonatsFullscreen').innerHTML = monatsHtml;
    document.getElementById('sparkontenChartLegendGesamtFullscreen').innerHTML = gesamtHtml;

  } catch (err) {
    console.error('renderSparkontenChart error:', err);
  }
}

// ✨ Chart.js loading management
let chartLoadRetries = 0;
const MAX_CHART_RETRIES = 50; // 5 Sekunden max Wartezeit (50 * 100ms)

function waitForChartJS(callback, retries = 0) {
  if (typeof Chart !== 'undefined') {
    // Chart.js ist geladen!
    callback();
  } else if (retries < MAX_CHART_RETRIES) {
    // Warte 100ms und versuche es nochmal
    setTimeout(() => waitForChartJS(callback, retries + 1), 100);
  } else {
    // Timeout - Chart.js hat zu lange gedauert
    console.warn('Chart.js loading timeout - charts may not display');
  }
}

function renderFixkostenChart() {
  try {
    // Check if Chart.js is loaded
    if (typeof Chart === 'undefined') {
      console.warn('Chart.js not loaded yet, skipping charts');
      return;
    }
    
    if (!diagrammSichtbar('tab1', fixkostenChartCache)) return;
    
    // v4.2.0: Nutze precomputed data statt neu zu berechnen!
    const chartData = precomputeFixkostenChartData();
    
    if (!chartData) {
      document.getElementById('fixkostenChartLegendJahres').innerHTML = '<p style="color: #999;">Noch keine Fixkosten eingegeben</p>';
      document.getElementById('fixkostenChartLegendMonats').innerHTML = '<p style="color: #999;">Noch keine Fixkosten eingegeben</p>';
      document.getElementById('fixkostenChartLegendGesamt').innerHTML = '<p style="color: #999;">Noch keine Fixkosten eingegeben</p>';
      return;
    }

    const colors = [
      '#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6', '#EC4899',
      '#14B8A6', '#F97316', '#6366F1', '#06B6D4', '#84CC16', '#EA580C'
    ];

    // v4.2.0: Nutze die VORBERECHNETEN Daten statt neu zu berechnen!
    if (chartData.jahresLabels.length > 0) {
      createFixkostenChart('fixkostenChartJahres', chartData.jahresLabels, chartData.jahresValues, colors, chartData.jahresTotal);
    } else {
      document.getElementById('fixkostenChartLegendJahres').innerHTML = '<p style="color: #999; text-align: center;">Keine Jahresausgaben</p>';
    }
    
    if (chartData.monatsLabels.length > 0) {
      createFixkostenChart('fixkostenChartMonats', chartData.monatsLabels, chartData.monatsValues, colors, chartData.monatsTotal);
    } else {
      document.getElementById('fixkostenChartLegendMonats').innerHTML = '<p style="color: #999; text-align: center;">Keine Monatsausgaben</p>';
    }

    if (chartData.gesamtLabels.length > 0) {
      createFixkostenChart('fixkostenChartGesamt', chartData.gesamtLabels, chartData.gesamtValues, colors, chartData.gesamtTotal);
    } else {
      document.getElementById('fixkostenChartLegendGesamt').innerHTML = '<p style="color: #999; text-align: center;">Keine Daten</p>';
    }

    // Render Fullscreen Charts
    if (isFixkostenChartFullscreen && chartData.jahresLabels.length > 0) {
      createFixkostenChart('fixkostenChartJahresFullscreen', chartData.jahresLabels, chartData.jahresValues, colors, chartData.jahresTotal);
    }
    
    if (isFixkostenChartFullscreen && chartData.monatsLabels.length > 0) {
      createFixkostenChart('fixkostenChartMonatsFullscreen', chartData.monatsLabels, chartData.monatsValues, colors, chartData.monatsTotal);
    }

  if (isFixkostenChartFullscreen && chartData.gesamtLabels.length > 0) {
    createFixkostenChart('fixkostenChartGesamtFullscreen', chartData.gesamtLabels, chartData.gesamtValues, colors, chartData.gesamtTotal);
  }

  // Update normal legends - v4.2.1 BUGFIX: Use chartData prefix!
  let jahreslHtml = createLegendHtml(chartData.jahresLabels, chartData.jahresValues, colors, chartData.jahresTotal);
  let monatsHtml = createLegendHtml(chartData.monatsLabels, chartData.monatsValues, colors, chartData.monatsTotal);
  let gesamtHtml = createLegendHtmlGesamt(chartData.gesamtLabels, chartData.gesamtValues, colors, chartData.gesamtTotal);
  
  document.getElementById('fixkostenChartLegendJahres').innerHTML = jahreslHtml;
  document.getElementById('fixkostenChartLegendMonats').innerHTML = monatsHtml;
  document.getElementById('fixkostenChartLegendGesamt').innerHTML = gesamtHtml;

  // Update fullscreen legends
  document.getElementById('fixkostenChartLegendJahresFullscreen').innerHTML = jahreslHtml;
  document.getElementById('fixkostenChartLegendMonatsFullscreen').innerHTML = monatsHtml;
  document.getElementById('fixkostenChartLegendGesamtFullscreen').innerHTML = gesamtHtml;
  } catch (e) {
    console.error('renderFixkostenChart error:', e);
    // Fallback: Just show legends without charts
    const fallbackMsg = '<p style="color: #999; text-align: center;">Charts können nicht geladen werden</p>';
    document.getElementById('fixkostenChartLegendJahres').innerHTML = fallbackMsg;
    document.getElementById('fixkostenChartLegendMonats').innerHTML = fallbackMsg;
    document.getElementById('fixkostenChartLegendGesamt').innerHTML = fallbackMsg;
  }
}

function createLegendHtml(labels, values, colors, total) {
  if (labels.length === 0) return '<p style="color: #999; text-align: center;">Keine Daten</p>';
  
  let legendHtml = '<div style="display: flex; flex-direction: column; gap: 0.5rem;">';
  labels.forEach((label, idx) => {
    const value = values[idx];
    const percent = total > 0 ? ((value / total) * 100).toFixed(1) : 0;
    legendHtml += `
      <div style="display: flex; align-items: center; gap: 0.5rem;">
        <div style="width: 12px; height: 12px; background: ${colors[idx % colors.length]}; border-radius: 2px; flex-shrink: 0;"></div>
        <div style="font-size: 11px; flex: 1;">
          <div style="font-weight: 600; color: #333;">${label}</div>
          <div style="color: #666;">€${value.toFixed(2)} (${percent}%)</div>
        </div>
      </div>
    `;
  });
  legendHtml += '</div>';
  return legendHtml;
}

function createLegendHtmlGesamt(labels, values, colors, total) {
  if (labels.length === 0) return '<p style="color: #999; text-align: center;">Keine Daten</p>';
  
  let legendHtml = '<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem;">';
  labels.forEach((label, idx) => {
    const value = values[idx];
    const percent = total > 0 ? ((value / total) * 100).toFixed(1) : 0;
    legendHtml += `
      <div style="display: flex; align-items: center; gap: 0.5rem;">
        <div style="width: 16px; height: 16px; background: ${colors[idx % colors.length]}; border-radius: 3px; flex-shrink: 0;"></div>
        <div style="font-size: 11px;">
          <div style="font-weight: 600; color: #333;">${label}</div>
          <div style="color: #666;">€${value.toFixed(2)} (${percent}%)</div>
        </div>
      </div>
    `;
  });
  legendHtml += '</div>';
  return legendHtml;
}

function createFixkostenChart(canvasId, labels, values, colors, total) {
  try {
    // Check if Chart.js is loaded
    if (typeof Chart === 'undefined') {
      console.warn('Chart.js not available for', canvasId);
      return;
    }
    
    const ctx = document.getElementById(canvasId);
    if (!ctx) return;
    
    if (ctx.chart) {
      ctx.chart.destroy();
    }
    
    // Plugin für Text in der Mitte
    const textCenter = {
      id: 'textCenter',
      beforeDatasetsDraw(chart) {
        const { width, height, ctx: chartCtx } = chart;
        chartCtx.restore();
        
        // Gesamtbetrag in der Mitte anzeigen
        const fontSize = (height / 200).toFixed(2);
        chartCtx.font = `bold ${fontSize}em sans-serif`;
        chartCtx.textBaseline = 'middle';
        chartCtx.textAlign = 'center';
        chartCtx.fillStyle = '#333';
        
        const text = `€${total.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        chartCtx.fillText(text, width / 2, height / 2);
        
        // Kleinerer Text darunter
        chartCtx.font = `${(fontSize * 0.5).toFixed(2)}em sans-serif`;
        chartCtx.fillStyle = '#999';
        chartCtx.fillText('Gesamt', width / 2, height / 2 + height / 10);
        
        chartCtx.save();
      }
    };
    
    ctx.chart = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: labels,
        datasets: [{
          data: values,
          backgroundColor: colors.slice(0, labels.length),
          borderColor: '#fff',
          borderWidth: 3,
          borderRadius: 4
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
        tooltip: {
          callbacks: {
            label: function(context) {
              const label = context.label || '';
              const value = context.parsed || 0;
              const percentage = ((value / total) * 100).toFixed(1);
              return `${label}: €${value.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (${percentage}%)`;
            }
          },
          backgroundColor: 'rgba(0, 0, 0, 0.8)',
          padding: 10,
          titleFont: { size: 13, weight: 'bold' },
          bodyFont: { size: 12 },
          borderColor: '#fff',
          borderWidth: 1
        }
      }
    },
    plugins: [textCenter]
  });
  } catch (e) {
    console.error('createFixkostenChart error:', e);
    // Silently fail - charts are optional
  }
}

let isFixkostenChartFullscreen = false;
let isSparkontenChartFullscreen = false;

function toggleFixkostenChartSize() {
  isFixkostenChartFullscreen = !isFixkostenChartFullscreen;
  const modal = document.getElementById('chartFullscreenModal');
  
  if (isFixkostenChartFullscreen) {
    modal.classList.add('active');
    waitForChartJS(() => renderFixkostenChart());
  } else {
    modal.classList.remove('active');
  }
}

// ✨ v4.0.7.7.5: NEU! Sparkonten Fullscreen Toggle
function toggleSparkontenChartSize() {
  isSparkontenChartFullscreen = !isSparkontenChartFullscreen;
  const modal = document.getElementById('chartFullscreenModalSparkonten');
  
  if (isSparkontenChartFullscreen) {
    modal.classList.add('active');
    waitForChartJS(() => renderSparkontenChart());
  } else {
    modal.classList.remove('active');
  }
}

