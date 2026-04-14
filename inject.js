(function() {
    // 拦截 Fetch
    const _originalFetch = window.fetch;
    window.fetch = function(...args) {
        try {
            let auth = null;
            if (args[1] && args[1].headers) {
                const headers = new Headers(args[1].headers);
                auth = headers.get('Authorization');
            } else if (args[0] instanceof Request) {
                auth = args[0].headers.get('Authorization');
            }
            if (auth && auth.includes('Bearer ')) {
                window.postMessage({ type: 'CC98_HIJACKED_TOKEN', token: auth.replace('Bearer ', '') }, '*');
            }
        } catch(e) {}
        return _originalFetch.apply(this, args);
    };

    // 拦截 XHR
    const _originalXHR = window.XMLHttpRequest.prototype.setRequestHeader;
    window.XMLHttpRequest.prototype.setRequestHeader = function(header, value) {
        if (header.toLowerCase() === 'authorization' && value.includes('Bearer ')) {
            window.postMessage({ type: 'CC98_HIJACKED_TOKEN', token: value.replace('Bearer ', '') }, '*');
        }
        return _originalXHR.apply(this, arguments);
    };
})();