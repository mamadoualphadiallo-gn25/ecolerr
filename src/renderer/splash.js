document.getElementById('v').textContent = 'Version ' + (new URLSearchParams(location.search).get('v') || '');
