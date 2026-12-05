/*
 * AiClient.js
 * AI 伴写/自动补全的公共客户端：接口地址、补全开关、流式请求。
 */

define([], function () { 'use strict';

    var ENDPOINT_KEY = 'de-ai-endpoint-v2';
    var LEGACY_ENDPOINT_KEY = 'de-ai-endpoint';
    var AUTOCOMPLETE_KEY = 'de-ai-autocomplete';

    // 旧版本把接口地址保存成示例站（3000），会导致补全请求发错服务，升级时清掉
    try {
        Common.localStorage.removeItem(LEGACY_ENDPOINT_KEY);
    } catch (e) {}

    function trimString(value) {
        return String(null === value || undefined === value ? '' : value).replace(/^\s+|\s+$/g, '');
    }

    // 编辑器 iframe 由 DocService 提供，同源请求会经过前置网关；/ai/chat 由 DocService 处理
    function getEndpoint() {
        var saved = '';
        try {
            saved = Common.localStorage.getItem(ENDPOINT_KEY) || '';
        } catch (e) {}

        return saved || window.location.origin;
    }

    function setEndpoint(value) {
        var endpoint = trimString(value).replace(/\/+$/, '');
        try {
            Common.localStorage.setItem(ENDPOINT_KEY, endpoint);
        } catch (e) {}
        return endpoint;
    }

    function isAutocompleteEnabled() {
        try {
            return Common.localStorage.getBool(AUTOCOMPLETE_KEY);
        } catch (e) {
            return false;
        }
    }

    function setAutocompleteEnabled(enabled) {
        try {
            Common.localStorage.setBool(AUTOCOMPLETE_KEY, !!enabled);
        } catch (e) {}
    }

    // 逐行读取 SSE：data: {"text":"…"} / data: {"error":"…"} / data: [DONE]
    function readSSE(response, onText) {
        var reader = response.body.getReader(),
            decoder = (window.TextDecoder ? new TextDecoder('utf-8') : null),
            buffer = '';

        function handleLine(line) {
            line = line.replace(/\r$/, '');
            if (!line || 0 === line.indexOf(':'))
                return false;
            if (0 !== line.indexOf('data:'))
                return false;

            var data = line.slice(5).replace(/^\s+/, '');
            if ('[DONE]' === data)
                return true;

            try {
                var parsed = JSON.parse(data);
                if (parsed.error)
                    throw new Error(parsed.error);
                if (parsed.text && onText)
                    onText(parsed.text);
            } catch (e) {
                if (e instanceof SyntaxError)
                    return false;
                throw e;
            }
            return false;
        }

        function pump() {
            return reader.read().then(function (result) {
                if (result.done) {
                    if (buffer) {
                        try { handleLine(buffer); } catch (e) {}
                    }
                    return;
                }

                buffer += decoder ? decoder.decode(result.value, {stream: true}) : String.fromCharCode.apply(null, result.value);

                var index;
                while ((index = buffer.indexOf('\n')) >= 0) {
                    var line = buffer.slice(0, index);
                    buffer = buffer.slice(index + 1);
                    if (handleLine(line))
                        return;
                }

                return pump();
            });
        }

        return pump();
    }

    /**
     * 调用 DocService 的 /ai/chat 并逐段回调文本。
     * @param {Object} body     请求体（mode/prompt/context 等）
     * @param {Object} handlers {onText, signal}
     * @returns {Promise}
     */
    function chatStream(body, handlers) {
        handlers = handlers || {};

        if (!window.fetch) {
            return Promise.reject(new Error('当前浏览器不支持流式请求'));
        }

        var endpoint = getEndpoint();
        if (!endpoint) {
            return Promise.reject(new Error('请填写 AI 接口地址'));
        }

        return window.fetch(endpoint + '/ai/chat', {
            method: 'POST',
            headers: {'Content-Type': 'application/json; charset=utf-8'},
            body: JSON.stringify(body || {}),
            signal: handlers.signal
        }).then(function (response) {
            var contentType = response.headers.get('content-type') || '';

            if (!response.ok) {
                return response.json().catch(function () { return {}; }).then(function (data) {
                    throw new Error((data && data.error) || ('请求失败（HTTP ' + response.status + '）'));
                });
            }

            // 网关若缓冲/转换了响应，退回普通 JSON
            if (contentType.indexOf('text/event-stream') < 0) {
                return response.json().then(function (data) {
                    if (data && data.error)
                        throw new Error(data.error);
                    if (data && data.text && handlers.onText)
                        handlers.onText(data.text);
                });
            }

            return readSSE(response, handlers.onText);
        });
    }

    return {
        ENDPOINT_KEY: ENDPOINT_KEY,
        AUTOCOMPLETE_KEY: AUTOCOMPLETE_KEY,
        trimString: trimString,
        getEndpoint: getEndpoint,
        setEndpoint: setEndpoint,
        isAutocompleteEnabled: isAutocompleteEnabled,
        setAutocompleteEnabled: setAutocompleteEnabled,
        chatStream: chatStream
    };
});
