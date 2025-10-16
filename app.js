/*
 * Quanta Analytica GDELT Explorer
 *
 * This script powers the client-side functionality for the GDELT Explorer web app.
 * It uses the GDELT DOC and GEO APIs to fetch article metadata, plot events on
 * a satellite map, and build an interactive co‑occurrence network graph. The
 * queries defined below can be customised to suit the needs of your analysis.
 */

// List of queries with human‑readable labels and associated search terms
const gdeltQueries = [
  {
    name: 'South China Sea',
    docQuery: 'south+china+sea',
    geoQuery: 'south+china+sea'
  },
  {
    name: 'Ukraine Russia Conflict',
    docQuery: 'ukraine+russia+conflict',
    geoQuery: 'ukraine+russia+conflict'
  },
  {
    name: 'Niger Coup',
    docQuery: 'niger+coup',
    geoQuery: 'niger+coup'
  },
  {
    name: 'Climate Change Asia',
    docQuery: 'climate+change+asia',
    geoQuery: 'climate+change+asia'
  },
  {
    name: 'Terrorism Africa',
    docQuery: 'terrorism+africa',
    geoQuery: 'terrorism+africa'
  }
];

// Application state
let currentQueryIndex = null;
let currentResults = [];
let currentGeoResults = [];
let invalidQueries = [];

// Map related variables
let map;
let markerLayer;

// D3 graph variables
let svg;
let simulation;
let linkGroup;
let nodeGroup;

/**
 * Initialise the application once the DOM is ready
 */
function initApp() {
  renderQueryButtons();
  initMap();
  initGraph();
  attachEventHandlers();
  testQueries();
}

/**
 * Generate buttons for each configured query and attach click listeners
 */
function renderQueryButtons() {
  const container = document.getElementById('queryButtons');
  container.innerHTML = '';
  gdeltQueries.forEach((q, idx) => {
    const btn = document.createElement('button');
    btn.className = 'btn btn-primary';
    btn.textContent = q.name;
    btn.dataset.index = idx;
    btn.addEventListener('click', () => runQuery(idx));
    container.appendChild(btn);
  });
}

/**
 * Attach event listeners for form elements and buttons
 */
function attachEventHandlers() {
  document.getElementById('refreshBtn').addEventListener('click', () => {
    if (currentQueryIndex !== null) runQuery(currentQueryIndex);
  });
  document.getElementById('exportJsonBtn').addEventListener('click', exportToJSON);
  document.getElementById('exportCsvBtn').addEventListener('click', exportToCSV);
  document.getElementById('exportXmlBtn').addEventListener('click', exportToXML);
  document.getElementById('nodeFilter').addEventListener('input', handleNodeFilter);
}

/**
 * Fetch articles from the GDELT DOC 2.0 API for the selected query and update UI
 * @param {number} index Index of the selected query
 */
async function runQuery(index) {
  currentQueryIndex = index;
  const query = gdeltQueries[index];
  const maxRecords = parseInt(document.getElementById('maxRecords').value, 10) || 250;
  const docUrl = `https://api.gdeltproject.org/api/v2/doc/doc?query=${query.docQuery}&mode=ArtList&format=json&maxrecords=${maxRecords}`;
  showInfo('Fetching data…');
  try {
    const resp = await fetch(docUrl);
    if (!resp.ok) throw new Error(`HTTP error ${resp.status}`);
    const data = await resp.json();
    if (!data || !data.articles || !Array.isArray(data.articles) || data.articles.length === 0) {
      throw new Error('No results returned');
    }
    currentResults = data.articles;
    displayResults(currentResults);
    // fetch geo results in parallel for mapping and network graph
    fetchGeoData(query.geoQuery, maxRecords)
      .then(geoData => {
        currentGeoResults = geoData;
        updateMap(currentGeoResults);
        updateGraph(currentGeoResults);
      })
      .catch(err => {
        console.error('Geo fetch error:', err);
      });
    hideInfo();
  } catch (err) {
    console.error('Query fetch error:', err);
    showInfo(`Error fetching results: ${err.message}`, true);
  }
}

/**
 * Fetch event data from the GDELT GEO 2.0 API
 * @param {string} searchTerm Encoded search term used in queries
 * @param {number} maxRecords Maximum number of records to return
 * @returns {Promise<Array>} Promise resolving to array of geo events
 */
async function fetchGeoData(searchTerm, maxRecords) {
  const url = `https://api.gdeltproject.org/api/v2/geo/geo?query=${searchTerm}&format=json&maxrecords=${maxRecords}`;
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`HTTP error ${resp.status}`);
  const data = await resp.json();
  if (!data || !data.geo || !Array.isArray(data.geo)) throw new Error('Invalid geo data');
  return data.geo;
}

/**
 * Display article results in the HTML table
 * @param {Array} articles Array of article objects returned by GDELT DOC API
 */
function displayResults(articles) {
  const tbody = document.getElementById('resultsTable').querySelector('tbody');
  tbody.innerHTML = '';
  articles.forEach((article, idx) => {
    const tr = document.createElement('tr');
    const numberTd = document.createElement('td');
    numberTd.textContent = idx + 1;
    const titleTd = document.createElement('td');
    const link = document.createElement('a');
    link.href = article.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = article.title || '(no title)';
    titleTd.appendChild(link);
    const dateTd = document.createElement('td');
    const date = article.seendate || article.publishdate || article.date;
    dateTd.textContent = date ? new Date(date).toLocaleString() : '';
    const sourceTd = document.createElement('td');
    sourceTd.textContent = article.sourceCountry || article.domain || '';
    tr.appendChild(numberTd);
    tr.appendChild(titleTd);
    tr.appendChild(dateTd);
    tr.appendChild(sourceTd);
    tbody.appendChild(tr);
  });
}

/**
 * Export current article results to a JSON file and trigger download
 */
function exportToJSON() {
  if (!currentResults || currentResults.length === 0) return;
  const blob = new Blob([JSON.stringify(currentResults, null, 2)], { type: 'application/json' });
  saveAs(blob, 'gdelt_results.json');
}

/**
 * Convert an array of objects to CSV string
 * @param {Array} arr Array of objects
 */
function toCSV(arr) {
  const replacer = (value) => (value === null || value === undefined ? '' : value);
  const header = Object.keys(arr[0]);
  const csvRows = [header.join(',')];
  arr.forEach(row => {
    const values = header.map(field => {
      const val = replacer(row[field]);
      // escape double quotes and commas
      const escaped = typeof val === 'string' ? '"' + val.replace(/"/g, '""') + '"' : val;
      return escaped;
    });
    csvRows.push(values.join(','));
  });
  return csvRows.join('\n');
}

/**
 * Export current article results to a CSV file
 */
function exportToCSV() {
  if (!currentResults || currentResults.length === 0) return;
  const csv = toCSV(currentResults);
  const blob = new Blob([csv], { type: 'text/csv' });
  saveAs(blob, 'gdelt_results.csv');
}

/**
 * Convert an array of objects to a simple XML string
 * @param {Array} arr Array of objects
 */
function toXML(arr) {
  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n<Articles>\n';
  arr.forEach(item => {
    xml += '  <Article>\n';
    Object.keys(item).forEach(key => {
      const value = item[key] === null || item[key] === undefined ? '' : String(item[key]).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      xml += `    <${key}>${value}</${key}>\n`;
    });
    xml += '  </Article>\n';
  });
  xml += '</Articles>';
  return xml;
}

/**
 * Export current article results to an XML file
 */
function exportToXML() {
  if (!currentResults || currentResults.length === 0) return;
  const xml = toXML(currentResults);
  const blob = new Blob([xml], { type: 'application/xml' });
  saveAs(blob, 'gdelt_results.xml');
}

/**
 * Display an informational message in the results area
 * @param {string} message Message to display
 * @param {boolean} isError Whether the message represents an error
 */
function showInfo(message, isError = false) {
  const infoDiv = document.getElementById('resultsInfo');
  infoDiv.className = isError ? 'alert alert-danger' : 'alert alert-info';
  infoDiv.textContent = message;
  infoDiv.classList.remove('d-none');
}

/**
 * Hide the info message area
 */
function hideInfo() {
  const infoDiv = document.getElementById('resultsInfo');
  infoDiv.classList.add('d-none');
}

/**
 * Initialise the Leaflet map with a satellite basemap
 */
function initMap() {
  map = L.map('mapView', {
    center: [20, 0],
    zoom: 2,
    scrollWheelZoom: true
  });
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    attribution: 'Tiles © Esri &mdash; Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EGP, and the GIS User Community',
    maxZoom: 18
  }).addTo(map);
  markerLayer = L.layerGroup().addTo(map);
}

/**
 * Update markers on the map based on geo events returned from GDELT GEO API
 * @param {Array} geoData Array of geo event objects
 */
function updateMap(geoData) {
  if (!map) return;
  markerLayer.clearLayers();
  geoData.forEach(event => {
    const lat = parseFloat(event.lat);
    const lon = parseFloat(event.lon);
    if (isNaN(lat) || isNaN(lon)) return;
    const title = event.sourceArticle || event.url || 'Unknown';
    const date = event.day || event.eventDate || '';
    const actor1 = event.actor1Name || event.Actor1Name || '';
    const actor2 = event.actor2Name || event.Actor2Name || '';
    const tone = event.tone || '';
    const eventType = event.eventType || '';
    const popupContent = `<strong>${title}</strong><br>` +
      `Date: ${date}<br>` +
      `Actors: ${actor1} ${actor2 ? ' & ' + actor2 : ''}<br>` +
      (tone ? `Tone: ${tone}<br>` : '') +
      (eventType ? `EventType: ${eventType}<br>` : '') +
      (event.url ? `<a href="${event.url}" target="_blank" rel="noopener noreferrer">Source</a>` : '');
    const marker = L.marker([lat, lon]);
    marker.bindPopup(popupContent);
    markerLayer.addLayer(marker);
  });
  // adjust map view to markers if any
  if (markerLayer.getLayers().length > 0) {
    const group = new L.featureGroup(markerLayer.getLayers());
    map.fitBounds(group.getBounds().pad(0.2));
  }
}

/**
 * Initialise an empty D3 force‑directed graph
 */
function initGraph() {
  svg = d3.select('#networkView').append('svg')
    .attr('width', '100%')
    .attr('height', '100%');
  // Create groups for links and nodes
  linkGroup = svg.append('g').attr('class', 'links');
  nodeGroup = svg.append('g').attr('class', 'nodes');
  // Initialize force simulation
  simulation = d3.forceSimulation()
    .force('link', d3.forceLink().id(d => d.id).distance(100))
    .force('charge', d3.forceManyBody().strength(-300))
    .force('center', d3.forceCenter())
    .force('collision', d3.forceCollide().radius(40));
  // Resize simulation on window resize
  window.addEventListener('resize', () => {
    updateGraph(currentGeoResults);
  });
}

/**
 * Update the network graph based on geo events
 * @param {Array} geoData Array of geo event objects
 */
function updateGraph(geoData) {
  if (!svg || !simulation) return;
  // Build nodes and links from actor names
  const nodeMap = new Map();
  const links = [];
  geoData.forEach(event => {
    const actor1 = event.actor1Name || event.Actor1Name;
    const actor2 = event.actor2Name || event.Actor2Name;
    if (!actor1 || !actor2) return;
    // Create nodes if not exist
    if (!nodeMap.has(actor1)) nodeMap.set(actor1, { id: actor1, count: 0 });
    if (!nodeMap.has(actor2)) nodeMap.set(actor2, { id: actor2, count: 0 });
    nodeMap.get(actor1).count += 1;
    nodeMap.get(actor2).count += 1;
    // Add link between actors
    links.push({ source: actor1, target: actor2 });
  });
  const nodes = Array.from(nodeMap.values());
  // Clear existing graph
  linkGroup.selectAll('*').remove();
  nodeGroup.selectAll('*').remove();
  // Bind data
  const linkElements = linkGroup.selectAll('line')
    .data(links)
    .enter().append('line')
    .attr('stroke', '#999')
    .attr('stroke-opacity', 0.6)
    .attr('stroke-width', 1);
  const nodeElements = nodeGroup.selectAll('circle')
    .data(nodes)
    .enter().append('circle')
    .attr('r', d => 5 + Math.sqrt(d.count))
    .attr('fill', '#007bff')
    .call(d3.drag()
      .on('start', dragStarted)
      .on('drag', dragged)
      .on('end', dragEnded))
    .on('mouseover', (event, d) => {
      showNodeTooltip(event, d);
    })
    .on('mouseout', hideNodeTooltip);
  // Add labels (optional) as titles
  nodeElements.append('title').text(d => d.id);
  simulation.nodes(nodes).on('tick', () => {
    linkElements.attr('x1', d => d.source.x)
      .attr('y1', d => d.source.y)
      .attr('x2', d => d.target.x)
      .attr('y2', d => d.target.y);
    nodeElements.attr('cx', d => d.x)
      .attr('cy', d => d.y);
  });
  simulation.force('link').links(links);
  simulation.alpha(1).restart();
}

/**
 * D3 drag event handlers
 */
function dragStarted(event, d) {
  if (!event.active) simulation.alphaTarget(0.3).restart();
  d.fx = d.x;
  d.fy = d.y;
}
function dragged(event, d) {
  d.fx = event.x;
  d.fy = event.y;
}
function dragEnded(event, d) {
  if (!event.active) simulation.alphaTarget(0);
  d.fx = null;
  d.fy = null;
}

/**
 * Display a tooltip when hovering over a graph node
 * @param {PointerEvent} event Mouse event
 * @param {Object} node Node data
 */
function showNodeTooltip(event, node) {
  // Use native browser tooltip via title attribute; D3 title used above
}
function hideNodeTooltip() {
  // intentionally blank – tooltips handled by <title> element
}

/**
 * Handle node filtering when user types into the filter box
 */
function handleNodeFilter(event) {
  const keyword = event.target.value.toLowerCase();
  nodeGroup.selectAll('circle').attr('fill', d => {
    return keyword && d.id.toLowerCase().includes(keyword) ? '#dc3545' : '#007bff';
  });
}

/**
 * Run a small fetch for each query to detect invalid queries on page load
 */
async function testQueries() {
  const listEl = document.getElementById('invalidList');
  listEl.innerHTML = '';
  invalidQueries = [];
  for (const [index, q] of gdeltQueries.entries()) {
    const testUrl = `https://api.gdeltproject.org/api/v2/doc/doc?query=${q.docQuery}&mode=ArtList&format=json&maxrecords=1`;
    try {
      const resp = await fetch(testUrl);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      if (!data || !data.articles || data.articles.length === 0) throw new Error('No results');
      // query is valid
    } catch (err) {
      invalidQueries.push({ name: q.name, error: err.message });
    }
  }
  // Display invalid queries in debug tab
  if (invalidQueries.length === 0) {
    const li = document.createElement('li');
    li.className = 'list-group-item';
    li.textContent = 'All queries returned results.';
    listEl.appendChild(li);
  } else {
    invalidQueries.forEach(item => {
      const li = document.createElement('li');
      li.className = 'list-group-item list-group-item-danger';
      li.textContent = `${item.name}: ${item.error}`;
      listEl.appendChild(li);
    });
  }
  // Auto-run first valid query if exists
  const firstValidIndex = gdeltQueries.findIndex(q => !invalidQueries.find(inv => inv.name === q.name));
  if (firstValidIndex >= 0) {
    runQuery(firstValidIndex);
  }
}

// Initialise app when DOM content is loaded
document.addEventListener('DOMContentLoaded', initApp);