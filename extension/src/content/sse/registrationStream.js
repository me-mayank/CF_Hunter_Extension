import { backendURL } from '../../shared/constants.js';

export function startRegistrationStream(handle, onEvent, onComplete, onError) {
    let source;
    let closed = false;
    function close() {
        closed = true;
        source?.close();
    }
    backendURL().then(base => {
        if (closed) return;
        source = new EventSource(base + '/hunter/' + encodeURIComponent(handle) + '/events');
        source.onmessage = event => {
            const data = JSON.parse(event.data);
            const status = data.stage || data.status;
            if (status === 'READY' || status === 'FAILED') {
                close();
                onComplete({ ...data, status, profile: data.profile || data.payload });
            } else {
                onEvent(data);
            }
        };
        source.onerror = error => {
            close();
            onError(error);
        };
    }).catch(onError);
    return close;
}
