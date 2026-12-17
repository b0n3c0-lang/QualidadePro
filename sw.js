// Service Worker do Qualidade SP3 Enterprise (FonTech)
// IMPORTANTE: aumente o número da versão (v2.0 -> v2.1 -> v2.2...) toda vez que publicar
// uma atualização do app no GitHub. Isso descarta o cache antigo e faz os aparelhos
// receberem a versão nova (junto com o aviso "Nova versão disponível" dentro do app).
const CACHE_NAME = 'qualidade-sp3-v2.0.1';
const PREFIXO_CACHE = 'qualidade-sp3-';

// Arquivos do próprio app: precisam estar no cache para o app abrir sem internet
const ARQUIVOS_DO_APP = [
    './',
    './index.html',
    './manifest.json'
];

// Bibliotecas externas: guardadas "se der" (se uma falhar, a instalação NÃO é cancelada)
const ARQUIVOS_EXTERNOS = [
    'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap',
    'https://cdn.jsdelivr.net/npm/chart.js',
    'https://www.gstatic.com/firebasejs/10.7.1/firebase-app-compat.js',
    'https://www.gstatic.com/firebasejs/10.7.1/firebase-auth-compat.js',
    'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore-compat.js'
];

// Só estes endereços externos passam pelo cache. O resto (Firestore, login do Firebase etc.)
// vai direto para a internet, como se o Service Worker nem existisse.
const HOSTS_COM_CACHE = ['fonts.googleapis.com', 'fonts.gstatic.com', 'cdn.jsdelivr.net', 'www.gstatic.com'];

self.addEventListener('install', event => {
    event.waitUntil((async () => {
        const cache = await caches.open(CACHE_NAME);
        // cache:'reload' = busca direto no servidor (ignora cópias antigas guardadas pelo navegador)
        await cache.addAll(ARQUIVOS_DO_APP.map(url => new Request(url, { cache: 'reload' })));
        await Promise.allSettled(ARQUIVOS_EXTERNOS.map(url => cache.add(url)));
    })());
    self.skipWaiting();
});

// Limpa só os caches ANTIGOS DESTE app (nunca mexe no cache de outros apps do mesmo endereço)
// e assume o controle das abas já abertas.
self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys()
            .then(nomes => Promise.all(
                nomes.filter(n => n.startsWith(PREFIXO_CACHE) && n !== CACHE_NAME).map(n => caches.delete(n))
            ))
            .then(() => self.clients.claim())
    );
});

// Estratégia:
// - Abrir/recarregar o app (navegação): REDE primeiro e sempre conferindo com o servidor
//   (cache:'no-cache'), para nunca mostrar uma versão velha por causa do cache do navegador.
//   Só usa o cache guardado se estiver sem internet.
// - Arquivos do app e bibliotecas (fontes, Chart.js, Firebase): cache primeiro.
// - Consultas de verificação de versão (?_u=...) e tudo que não é nosso: direto na internet.
self.addEventListener('fetch', event => {
    const req = event.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);

    if (req.mode === 'navigate') {
        event.respondWith((async () => {
            try {
                const resposta = await fetch(req, { cache: 'no-cache' });
                if (resposta && resposta.ok) {
                    const copia = resposta.clone();
                    event.waitUntil(caches.open(CACHE_NAME).then(c => c.put('./index.html', copia)));
                }
                return resposta;
            } catch (erro) {
                const cache = await caches.open(CACHE_NAME);
                return (await cache.match('./index.html')) || (await cache.match('./')) || Response.error();
            }
        })());
        return;
    }

    if (req.cache === 'no-store' || req.cache === 'reload' || url.searchParams.has('_u')) return;
    if (url.origin !== self.location.origin && !HOSTS_COM_CACHE.includes(url.hostname)) return;

    event.respondWith((async () => {
        const cache = await caches.open(CACHE_NAME);
        const guardado = await cache.match(req);
        if (guardado) return guardado;
        const resposta = await fetch(req);
        if (resposta && resposta.ok && resposta.type !== 'opaque') event.waitUntil(cache.put(req, resposta.clone()));
        return resposta;
    })());
});
