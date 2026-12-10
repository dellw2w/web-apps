/*
 * LocalFonts.js
 * 本机字体优先加载（实验开关）：文档使用的字体如果本机已安装，
 * 直接把本机字体二进制交给 sdkjs 字体引擎，跳过 /fonts 下载；
 * 任何一步失败都回退到原来的服务端字体加载。
 *
 * 浏览器要求：Chrome/Edge，HTTPS 或 localhost，首次启用需用户授权。
 */

define([], function () { 'use strict';

    var SETTING_KEY = 'de-settings-local-fonts';
    var DB_NAME = 'de-local-fonts';
    var DB_VERSION = 1;
    var STORE_NAME = 'fonts';
    var RESOLVE_TIMEOUT = 1500;          // provider 最多等待本机字体解析的时间
    var DB_ENTRY_MAX = 30 * 1024 * 1024; // 单个字体超过 30MB 不写入缓存

    var enabled = false;
    var fontIndex = null;
    var scanPromise = null;
    var scanFinished = false;
    var scanGeneration = 0;
    var blobPromises = {};
    var dbPromise = null;
    var providerInstalled = false;

    // 常见公文字体的名称别名（全部为 normalize 之后的形式）
    var ALIASES = {
        '仿宋gb2312': ['fangsonggb2312', 'fangsong'],
        'fangsonggb2312': ['仿宋gb2312', 'fangsong'],
        '楷体gb2312': ['kaitigb2312', 'kaiti'],
        'kaitigb2312': ['楷体gb2312', 'kaiti'],
        '方正小标宋简体': ['fzxiaobiaosongb05s', 'fzxiaobiaosong', 'xiaobiaosong'],
        'fzxiaobiaosongb05s': ['方正小标宋简体', 'xiaobiaosong'],
        '方正仿宋简体': ['fzfsj', 'fangzhengfangsong'],
        'fzfsj': ['方正仿宋简体', 'fangzhengfangsong'],
        '方正黑体简体': ['fzhtj', 'fangzhengheiti'],
        'fzhtj': ['方正黑体简体', 'fangzhengheiti'],
        '宋体': ['simsun'],
        'simsun': ['宋体'],
        '新宋体': ['nsimsun'],
        'nsimsun': ['新宋体'],
        '黑体': ['simhei'],
        'simhei': ['黑体'],
        '微软雅黑': ['microsoftyahei'],
        'microsoftyahei': ['微软雅黑'],
        '楷体': ['kaiti'],
        'kaiti': ['楷体'],
        '仿宋': ['fangsong'],
        'fangsong': ['仿宋']
    };

    function normalize(name) {
        return String(name || '').toLowerCase().replace(/[\s_\-\.]+/g, '');
    }

    function isSupported() {
        return !!(window.isSecureContext && typeof window.queryLocalFonts === 'function');
    }

    function getKeys(name) {
        var key = normalize(name);
        var keys = key ? [key] : [];
        var aliases = ALIASES[key];
        if (aliases) {
            for (var i = 0; i < aliases.length; i++) {
                if (keys.indexOf(aliases[i]) === -1)
                    keys.push(aliases[i]);
            }
        }
        return keys;
    }

    function openDb() {
        if (dbPromise)
            return dbPromise;

        dbPromise = new Promise(function (resolve) {
            try {
                if (!window.indexedDB) {
                    resolve(null);
                    return;
                }
                var request = window.indexedDB.open(DB_NAME, DB_VERSION);
                request.onupgradeneeded = function () {
                    var db = request.result;
                    if (!db.objectStoreNames.contains(STORE_NAME))
                        db.createObjectStore(STORE_NAME, {keyPath: 'name'});
                };
                request.onsuccess = function () {
                    resolve(request.result);
                };
                request.onerror = function () {
                    resolve(null);
                };
            } catch (e) {
                resolve(null);
            }
        });
        return dbPromise;
    }

    function dbGet(name) {
        return openDb().then(function (db) {
            if (!db)
                return null;
            return new Promise(function (resolve) {
                try {
                    var tx = db.transaction(STORE_NAME, 'readonly');
                    var request = tx.objectStore(STORE_NAME).get(name);
                    request.onsuccess = function () {
                        resolve(request.result ? request.result.data : null);
                    };
                    request.onerror = function () {
                        resolve(null);
                    };
                } catch (e) {
                    resolve(null);
                }
            });
        });
    }

    function dbPut(name, data) {
        if (!data || !data.length || data.length > DB_ENTRY_MAX)
            return Promise.resolve(false);

        return openDb().then(function (db) {
            if (!db)
                return false;
            return new Promise(function (resolve) {
                try {
                    var tx = db.transaction(STORE_NAME, 'readwrite');
                    tx.oncomplete = function () { resolve(true); };
                    tx.onerror = tx.onabort = function () { resolve(false); };
                    tx.objectStore(STORE_NAME).put({name: name, data: data, time: Date.now()});
                } catch (e) {
                    resolve(false);
                }
            });
        }).catch(function () {
            return false;
        });
    }

    function buildIndex(fonts) {
        var index = {};
        for (var i = 0; i < fonts.length; i++) {
            var font = fonts[i];
            if (!font)
                continue;
            var names = [font.fullName, font.family, font.postscriptName];
            var isRegular = !font.style || /regular|book|normal/i.test(font.style);
            for (var j = 0; j < names.length; j++) {
                var key = normalize(names[j]);
                if (!key)
                    continue;
                if (!index[key] || isRegular)
                    index[key] = font;
            }
        }
        return index;
    }

    function scan(force) {
        if (!isSupported())
            return Promise.resolve(null);

        if (force) {
            scanPromise = null;
            scanFinished = false;
            fontIndex = null;
            ++scanGeneration;
        }

        if (scanPromise)
            return scanPromise;
        if (scanFinished && !fontIndex)
            return Promise.resolve(null);

        var generation = scanGeneration;
        scanPromise = window.queryLocalFonts().then(function (fonts) {
            if (generation !== scanGeneration)
                return fontIndex;
            fontIndex = buildIndex(fonts || []);
            scanFinished = true;
            return fontIndex;
        }).catch(function (e) {
            // 便于排查权限策略/用户拒绝等问题，具体原因输出到控制台
            if (window.console && console.warn)
                console.warn('[LocalFonts] queryLocalFonts failed:', e);
            if (generation === scanGeneration) {
                scanPromise = null;
                scanFinished = true;
            }
            return null;
        });
        return scanPromise;
    }

    function findFont(name) {
        if (!fontIndex)
            return null;
        var keys = getKeys(name);
        for (var i = 0; i < keys.length; i++) {
            if (fontIndex[keys[i]])
                return fontIndex[keys[i]];
        }
        return null;
    }

    function readBlob(fontData) {
        return fontData.blob().then(function (blob) {
            if (blob.arrayBuffer)
                return blob.arrayBuffer();
            return new Response(blob).arrayBuffer();
        }).then(function (buffer) {
            return new Uint8Array(buffer);
        });
    }

    function dbGetFirst(keys) {
        var promise = Promise.resolve(null);
        keys.forEach(function (key) {
            promise = promise.then(function (found) {
                return found || dbGet(key);
            });
        });
        return promise;
    }

    function getLocalFontData(name) {
        var key = normalize(name);
        if (!key)
            return Promise.resolve(null);
        if (blobPromises[key])
            return blobPromises[key];

        // 缓存按“请求时的字体名”或其别名命中，例如文档里的“黑体”和加载时的“SimHei”
        var promise = dbGetFirst(getKeys(name)).then(function (cached) {
            if (cached && cached.length)
                return cached;

            return scan().then(function () {
                var font = findFont(name);
                if (!font)
                    return null;
                return readBlob(font).then(function (data) {
                    if (data && data.length)
                        dbPut(key, data).catch(function () {});
                    return data;
                });
            });
        }).catch(function () {
            return null;
        });

        blobPromises[key] = promise;
        return promise;
    }

    function resolveFont(name) {
        if (!enabled || !name)
            return null;

        var work = getLocalFontData(name);
        return new Promise(function (resolve) {
            var done = false;
            var timer = setTimeout(function () {
                if (done)
                    return;
                done = true;
                resolve(null);
            }, RESOLVE_TIMEOUT);

            work.then(function (data) {
                if (done)
                    return;
                done = true;
                clearTimeout(timer);
                resolve(data && data.length ? data : null);
            }, function () {
                if (done)
                    return;
                done = true;
                clearTimeout(timer);
                resolve(null);
            });
        });
    }

    // 当前文档使用的字体名（sdkjs 的 Fonts 是按数字索引的对象，值为 CFont）
    function getDocumentFontNames() {
        try {
            var doc = window.Asc && window.Asc.editor && window.Asc.editor.WordControl && window.Asc.editor.WordControl.m_oLogicDocument;
            var fonts = doc && doc.Fonts;
            if (!fonts)
                return [];
            return Object.keys(fonts).map(function (key) {
                return fonts[key] && fonts[key].name;
            }).filter(function (name) {
                return !!name;
            });
        } catch (e) {
            return [];
        }
    }

    // 启用时把当前文档用到的本机字体预先写入 IndexedDB，
    // 这样下次打开文档即使无法重新扫描（没有用户手势）也能直接命中缓存。
    function precacheDocumentFonts() {
        var names = getDocumentFontNames();
        for (var i = 0; i < names.length; i++)
            getLocalFontData(names[i]).catch(function () {});
    }

    function installProvider() {
        if (providerInstalled)
            return true;

        var fonts = window.AscFonts;
        if (!fonts || typeof fonts.setLocalFontProvider !== 'function')
            return false;

        fonts.setLocalFontProvider(function (fontName) {
            return enabled ? resolveFont(fontName) : null;
        });
        providerInstalled = true;
        return true;
    }

    function installProviderRetry(attempt) {
        if (installProvider())
            return;
        if (attempt < 50)
            setTimeout(function () {
                installProviderRetry(attempt + 1);
            }, 100);
    }

    function clearCache() {
        blobPromises = {};
        return openDb().then(function (db) {
            if (!db)
                return;
            return new Promise(function (resolve) {
                try {
                    var tx = db.transaction(STORE_NAME, 'readwrite');
                    tx.oncomplete = tx.onerror = tx.onabort = function () { resolve(); };
                    tx.objectStore(STORE_NAME).clear();
                } catch (e) {
                    resolve();
                }
            });
        }).catch(function () {});
    }

    function setEnabled(value) {
        if (!value) {
            enabled = false;
            try {
                Common.localStorage.setBool(SETTING_KEY, false);
            } catch (e) {}
            return Promise.resolve(true);
        }

        if (!isSupported())
            return Promise.reject(new Error('unsupported'));

        // 重新启用时清空旧缓存，确保读取到最新的本机字体
        return clearCache().then(function () {
            return scan(true);
        }).then(function (index) {
            if (!index)
                throw new Error('denied');
            enabled = true;
            try {
                Common.localStorage.setBool(SETTING_KEY, true);
            } catch (e) {}
            precacheDocumentFonts();
            return true;
        });
    }

    function init() {
        try {
            enabled = Common.localStorage.getBool(SETTING_KEY);
        } catch (e) {
            enabled = false;
        }
        installProviderRetry(0);

        // 启动时尝试后台扫描；没有权限时静默失败，后续统一回退服务端字体
        if (enabled)
            scan(false);
    }

    var api = {
        init: init,
        setEnabled: setEnabled,
        isEnabled: function () { return enabled; },
        isSupported: isSupported,
        clearCache: clearCache,
        _resolve: resolveFont
    };

    if (window.DE)
        window.DE.LocalFonts = api;

    return api;
});
