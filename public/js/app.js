/* Biblioteca Marista – interações da interface
   - busca instantânea, filtros, ordenação e "mostrar mais"
   - prazos (atrasado / vence hoje) calculados no navegador
   - capas dos livros (Amazon por ISBN + Google Books + Open Library) com cache local */
(function () {
  "use strict";

  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };

  function normalizar(t) {
    return (t || "").toString().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }

  // ------------------------------------------------------------------
  // Datas / prazos
  // ------------------------------------------------------------------
  function hojeISO() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  var HOJE = hojeISO();
  function diasEntre(a, b) { // b - a em dias
    return Math.round((Date.parse(b + "T12:00:00") - Date.parse(a + "T12:00:00")) / 86400000);
  }
  function estaAtrasado(prevista) { return !!prevista && prevista < HOJE; }

  function marcarPrazos() {
    var atrasados = 0;
    $$("[data-item]").forEach(function (el) {
      if (el.dataset.status === "emprestado" && estaAtrasado(el.dataset.prevista)) atrasados++;
    });
    $$("[data-total-atrasados]").forEach(function (el) { el.textContent = atrasados; });

    $$("[data-prazo]").forEach(function (el) {
      if (estaAtrasado(el.dataset.prevista)) {
        el.classList.add("prazo--atrasado");
        var box = el.closest(".livro__emprestimo");
        if (box) box.classList.add("is-atrasado");
      }
    });
    $$("[data-selo-prazo]").forEach(function (el) {
      var p = el.dataset.prevista;
      if (!p) return;
      var d = diasEntre(p, HOJE);
      if (d > 0) {
        el.className = "selo selo--atrasado";
        el.textContent = d === 1 ? "1 dia de atraso" : d + " dias de atraso";
      } else if (d === 0) {
        el.className = "selo selo--hoje";
        el.textContent = "Vence hoje";
      } else if (!el.textContent.trim()) {
        el.className = "selo selo--ok";
        el.textContent = -d === 1 ? "Falta 1 dia" : "Faltam " + (-d) + " dias";
      }
    });
  }

  // ------------------------------------------------------------------
  // Lista: busca, filtros, ordenação, paginação
  // ------------------------------------------------------------------
  function iniciarLista() {
    var lista = $("[data-lista]");
    if (!lista) return;
    var itens = $$("[data-item]", lista);
    var tamanhoPagina = parseInt(lista.dataset.pagina || "50", 10);
    var limite = tamanhoPagina;
    var input = $("[data-busca-input]");
    var selPrat = $("[data-prateleira-select]");
    var selOrdem = $("[data-ordem]");
    var contagem = $("[data-contagem]");
    var vazio = $("[data-vazio]");
    var mais = $("[data-mais]");
    var maisBtn = $("[data-mais-btn]");
    var filtro = "todos";

    function textoBusca(el) {
      var c = el.cloneNode(true);
      Array.prototype.forEach.call(c.querySelectorAll(".livro__acoes, .acoes, .selo, .capa__ph"), function (x) { x.remove(); });
      return c.textContent.replace(/\s+/g, " ");
    }
    function texto(el, sel) { var x = el.querySelector(sel); return x ? x.textContent : ""; }
    var dados = itens.map(function (el, i) {
      var capa = el.querySelector("[data-capa]");
      var autor = capa ? texto(capa, ".capa__ph-autor") : texto(el, "[data-a]");
      return {
        el: el, i: i,
        busca: normalizar(textoBusca(el) + " " + (capa ? capa.dataset.isbn + " " + (capa.dataset.isbn || "").replace(/[^0-9Xx]/g, "") : "")),
        id: parseInt(el.dataset.id, 10) || 0,
        titulo: normalizar(texto(el, "[data-t]")).trim(),
        autor: normalizar(autor).trim() || "~",
        prat: el.dataset.prateleira || "",
        pratN: normalizar(el.dataset.prateleira).trim(),
        status: el.dataset.status,
        prevista: el.dataset.prevista || "9999-99-99"
      };
    });

    // prateleiras (agrupando grafias diferentes, ex.: "InfantoJuvenil" e "Infantojuvenil")
    if (selPrat) {
      var mapa = {};
      dados.forEach(function (d) {
        if (!d.pratN) return;
        if (!mapa[d.pratN]) mapa[d.pratN] = { nome: d.prat.trim(), n: 0 };
        mapa[d.pratN].n++;
      });
      Object.keys(mapa).sort(function (a, b) { return a.localeCompare(b, "pt-BR"); }).forEach(function (k) {
        var o = document.createElement("option");
        o.value = k; o.textContent = mapa[k].nome + " (" + mapa[k].n + ")";
        selPrat.appendChild(o);
      });
      if (Object.keys(mapa).length < 2) selPrat.closest(".select").hidden = true;
    }
    if (selOrdem && lista.dataset.ordemPadrao) selOrdem.value = lista.dataset.ordemPadrao;

    var ordemAtual = "id";
    function ordenar(ordem) {
      if (ordem === ordemAtual && ordem !== lista.dataset.ordemPadrao) return;
      ordemAtual = ordem;
      var cmp = {
        id: function (a, b) { return a.id - b.id || a.i - b.i; },
        titulo: function (a, b) { return a.titulo.localeCompare(b.titulo, "pt-BR") || a.id - b.id; },
        autor: function (a, b) { return a.autor.localeCompare(b.autor, "pt-BR") || a.titulo.localeCompare(b.titulo, "pt-BR"); },
        prevista: function (a, b) { return a.prevista < b.prevista ? -1 : a.prevista > b.prevista ? 1 : a.id - b.id; }
      }[ordem] || function (a, b) { return a.i - b.i; };
      dados.sort(cmp);
      var frag = document.createDocumentFragment();
      dados.forEach(function (d) { frag.appendChild(d.el); });
      lista.appendChild(frag);
    }

    function aplicar(resetar) {
      if (resetar) limite = tamanhoPagina;
      var termos = normalizar(input ? input.value : "").split(/\s+/).filter(Boolean);
      var prat = selPrat ? selPrat.value : "";
      var total = 0, visiveis = 0;
      dados.forEach(function (d) {
        var ok = true;
        for (var t = 0; t < termos.length && ok; t++) if (d.busca.indexOf(termos[t]) === -1) ok = false;
        if (ok && prat && d.pratN !== prat) ok = false;
        if (ok && filtro !== "todos") {
          if (filtro === "disponivel") ok = d.status === "disponivel";
          else if (filtro === "emprestado") ok = d.status === "emprestado";
          else if (filtro === "atrasado") ok = d.status === "emprestado" && estaAtrasado(d.el.dataset.prevista);
        }
        if (ok) total++;
        var mostrar = ok && visiveis < limite;
        if (mostrar) visiveis++;
        d.el.hidden = !mostrar;
      });
      if (contagem) {
        contagem.textContent = total === dados.length && !termos.length
          ? (visiveis < total ? "Mostrando " + visiveis + " de " + total : total + (total === 1 ? " item" : " itens"))
          : total + (total === 1 ? " resultado" : " resultados") + (visiveis < total ? " · mostrando " + visiveis : "");
      }
      if (vazio) vazio.hidden = total > 0;
      if (mais) mais.hidden = visiveis >= total;
      if (maisBtn) maisBtn.textContent = "Mostrar mais (" + (total - visiveis) + " restantes)";
      Capas.observar();
    }

    var espera;
    if (input) {
      input.addEventListener("input", function () {
        clearTimeout(espera);
        espera = setTimeout(function () {
          aplicar(true);
          try {
            var u = new URL(location.href);
            if (input.value) u.searchParams.set(input.name || "q", input.value); else u.searchParams.delete(input.name || "q");
            history.replaceState(null, "", u);
          } catch (e) {}
        }, 90);
      });
      // Enter não recarrega a página: o filtro já é instantâneo
      var form = input.closest("form");
      if (form) form.addEventListener("submit", function (ev) { ev.preventDefault(); aplicar(true); });
      document.addEventListener("keydown", function (ev) {
        if (ev.key === "/" && document.activeElement && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) {
          ev.preventDefault(); input.focus(); input.select();
        }
        if (ev.key === "Escape" && document.activeElement === input && input.value) {
          input.value = ""; input.dispatchEvent(new Event("input"));
        }
      });
    }
    $$("[data-filtro]").forEach(function (b) {
      b.addEventListener("click", function () {
        $$("[data-filtro]").forEach(function (x) { x.classList.toggle("is-ativo", x === b); x.setAttribute("aria-pressed", x === b); });
        filtro = b.dataset.filtro;
        if (filtro === "atrasado" && selOrdem && selOrdem.value === "id") { selOrdem.value = "prevista"; ordenar("prevista"); }
        aplicar(true);
      });
    });
    if (selPrat) selPrat.addEventListener("change", function () { aplicar(true); });
    if (selOrdem) selOrdem.addEventListener("change", function () { ordenar(selOrdem.value); aplicar(true); });
    if (maisBtn) maisBtn.addEventListener("click", function () { limite += tamanhoPagina * 2; aplicar(false); });

    // carrega mais automaticamente ao chegar perto do fim
    if (mais && "IntersectionObserver" in window) {
      new IntersectionObserver(function (ents) {
        if (ents[0].isIntersecting && !mais.hidden) { limite += tamanhoPagina; aplicar(false); }
      }, { rootMargin: "600px" }).observe(mais);
    }

    if (selOrdem && selOrdem.value !== "id") ordenar(selOrdem.value);
    aplicar(true);
  }

  // ------------------------------------------------------------------
  // Capas
  // ------------------------------------------------------------------
  var CORES = [
    ["#005288", "#003A63"], ["#0096D7", "#005288"], ["#003A63", "#00213A"],
    ["#D9A20F", "#B07A00"], ["#E08A0B", "#B5650A"], ["#2D7D9A", "#1D5468"],
    ["#54585A", "#33373A"], ["#1F7A5A", "#11553D"]
  ];
  function hash(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); }

  var Capas = (function () {
    var CHAVE = "biblioteca-capas-v2";
    var NEG_VALIDADE = 1000 * 60 * 60 * 24 * 14; // tenta de novo depois de 14 dias
    var cache = {};
    try { cache = JSON.parse(localStorage.getItem(CHAVE) || "{}"); } catch (e) { cache = {}; }
    var salvarTimer;
    function salvar() {
      clearTimeout(salvarTimer);
      salvarTimer = setTimeout(function () {
        try { localStorage.setItem(CHAVE, JSON.stringify(cache)); }
        catch (e) { // cheio: guarda só as capas encontradas
          var so = {}; Object.keys(cache).forEach(function (k) { if (cache[k][0]) so[k] = cache[k]; });
          try { localStorage.setItem(CHAVE, JSON.stringify(so)); } catch (e2) {}
        }
      }, 400);
    }
    var googleBloqueado = false;
    try { googleBloqueado = Number(sessionStorage.getItem("capas-google-pausa") || 0) > Date.now(); } catch (e) {}
    var emAndamento = {};
    var fila = [], ativos = 0, MAX = 3;

    function phTexto(el, sel) { var x = el.querySelector(sel); return x ? x.textContent : ""; }
    function limparIsbn(i) { return (i || "").replace(/[^0-9Xx]/g, "").toUpperCase(); }
    function chaveDe(el) {
      var isbn = limparIsbn(el.dataset.isbn);
      if (isbn.length === 10 || isbn.length === 13) return "i:" + isbn;
      var t = normalizar(phTexto(el, ".capa__ph-titulo")).trim();
      if (!t || t === "novo livro") return "";
      return "t:" + t + "|" + normalizar(phTexto(el, ".capa__ph-autor")).trim();
    }

    function http(url) { return url.replace(/^http:/, "https:").replace("&edge=curl", ""); }

    function googleBuscar(q) {
      if (googleBloqueado) return Promise.resolve(null);
      var url = "https://www.googleapis.com/books/v1/volumes?maxResults=3&printType=books&fields=items(volumeInfo(title,imageLinks))&q=" + encodeURIComponent(q);
      return fetch(url).then(function (r) {
        if (r.status === 429 || r.status === 403) {
          googleBloqueado = true;
          try { sessionStorage.setItem("capas-google-pausa", String(Date.now() + 15 * 60 * 1000)); } catch (e) {}
          return null;
        }
        return r.ok ? r.json() : null;
      }).then(function (j) {
        if (!j || !j.items) return null;
        for (var i = 0; i < j.items.length; i++) {
          var l = j.items[i].volumeInfo && j.items[i].volumeInfo.imageLinks;
          if (l && (l.thumbnail || l.smallThumbnail)) return http(l.thumbnail || l.smallThumbnail);
        }
        return null;
      }).catch(function () { return null; });
    }
    function sondarImagem(url) { // resolve com a URL se for uma imagem de verdade (não o pixel de "sem capa")
      return new Promise(function (ok) {
        var img = new Image();
        img.referrerPolicy = "no-referrer";
        img.onload = function () { ok(img.naturalWidth > 40 ? url : null); };
        img.onerror = function () { ok(null); };
        img.src = url;
      });
    }
    function isbn10(isbn) {
      if (isbn.length === 10) return isbn;
      if (isbn.length !== 13 || isbn.indexOf("978") !== 0) return null;
      var c = isbn.slice(3, 12), s = 0;
      for (var i = 0; i < 9; i++) s += (10 - i) * parseInt(c[i], 10);
      var r = (11 - (s % 11)) % 11;
      return c + (r === 10 ? "X" : String(r));
    }
    function amazon(isbn) {
      var i10 = isbn10(isbn);
      if (!i10) return Promise.resolve(null);
      return sondarImagem("https://images-na.ssl-images-amazon.com/images/P/" + i10 + ".01.L.jpg");
    }
    function openLibrary(isbn) {
      return new Promise(function (ok) {
        var img = new Image();
        img.onload = function () { ok(img.naturalWidth > 10 ? img.src : null); };
        img.onerror = function () { ok(null); };
        img.src = "https://covers.openlibrary.org/b/isbn/" + isbn + "-M.jpg?default=false";
      });
    }
    function resolver(chave) {
      if (emAndamento[chave]) return emAndamento[chave];
      var p;
      if (chave.indexOf("i:") === 0) {
        var isbn = chave.slice(2);
        p = amazon(isbn).then(function (u) { return u || googleBuscar("isbn:" + isbn); }).then(function (u) { return u || openLibrary(isbn); });
      } else {
        var partes = chave.slice(2).split("|");
        var q = 'intitle:"' + partes[0] + '"' + (partes[1] ? ' inauthor:"' + partes[1].split(/[;,]/)[0] + '"' : "");
        p = partes[1] ? googleBuscar(q) : Promise.resolve(null);
      }
      emAndamento[chave] = p.then(function (url) {
        // não guarda "sem capa" quando o Google estava pausado (tenta de novo depois)
        if (url || !googleBloqueado) { cache[chave] = [url || "", Date.now()]; salvar(); }
        delete emAndamento[chave];
        return url;
      });
      return emAndamento[chave];
    }

    function mostrar(el, url) {
      if (!url || el.classList.contains("tem-imagem")) return;
      var img = el.querySelector("img");
      if (!img) { img = document.createElement("img"); img.alt = ""; img.decoding = "async"; el.appendChild(img); }
      img.onload = function () {
        // descarta imagens minúsculas (pixel de "sem capa")
        if (img.naturalWidth < 40) return;
        el.classList.add("tem-imagem");
      };
      img.referrerPolicy = "no-referrer";
      img.src = url;
    }

    function processar() {
      while (ativos < MAX && fila.length) {
        var el = fila.shift();
        var chave = el.dataset.chave;
        ativos++;
        resolver(chave).then((function (alvo) {
          return function (u) { ativos--; if (u) aplicarATodos(alvo.dataset.chave, u); processar(); };
        })(el));
      }
    }
    function aplicarATodos(chave, url) {
      $$('[data-capa][data-chave="' + chave.replace(/"/g, '\\"') + '"]').forEach(function (e) { mostrar(e, url); });
    }

    function preparar(el) {
      if (el.dataset.preparada) return;
      el.dataset.preparada = "1";
      var c = CORES[hash(phTexto(el, ".capa__ph-titulo")) % CORES.length];
      el.style.setProperty("--c1", c[0]); el.style.setProperty("--c2", c[1]);
      el.dataset.chave = chaveDe(el);
    }
    function carregar(el) {
      preparar(el);
      var chave = el.dataset.chave;
      if (!chave || el.dataset.pedida) return;
      el.dataset.pedida = "1";
      var c = cache[chave];
      if (c) {
        if (c[0]) return mostrar(el, c[0]);
        if (Date.now() - c[1] < NEG_VALIDADE) return;
      }
      fila.push(el); processar();
    }

    var io = "IntersectionObserver" in window ? new IntersectionObserver(function (ents) {
      ents.forEach(function (e) { if (e.isIntersecting) { io.unobserve(e.target); carregar(e.target); } });
    }, { rootMargin: "250px" }) : null;

    function observar() {
      $$("[data-capa]").forEach(function (el) {
        preparar(el);
        if (el.dataset.observada || el.dataset.pedida) return;
        if (el.closest("[hidden]")) return;
        el.dataset.observada = "1";
        if (io) io.observe(el); else carregar(el);
      });
    }
    function atualizar(el) { // usada no formulário quando o ISBN muda
      el.classList.remove("tem-imagem");
      delete el.dataset.pedida; delete el.dataset.preparada; delete el.dataset.observada;
      var img = el.querySelector("img"); if (img) img.remove();
      carregar(el);
    }
    return { observar: observar, atualizar: atualizar, reobservar: function (el) { delete el.dataset.observada; observar(); } };
  })();

  // ------------------------------------------------------------------
  // Formulários
  // ------------------------------------------------------------------
  function somarDias(iso, n) {
    var d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function iniciarFormularios() {
    var hoje = $("[data-hoje]"), prev = $("[data-prevista-input]");
    if (hoje && !hoje.value) hoje.value = HOJE;
    if (prev && !prev.value && hoje) prev.value = somarDias(hoje.value || HOJE, 7);
    $$("[data-prazo-dias]").forEach(function (b) {
      b.addEventListener("click", function () {
        prev.value = somarDias((hoje && hoje.value) || HOJE, parseInt(b.dataset.prazoDias, 10));
        $$("[data-prazo-dias]").forEach(function (x) { x.classList.toggle("is-ativo", x === b); });
      });
    });

    // prévia da capa no cadastro/edição
    var form = $("[data-form-livro]");
    var prevCapa = $("[data-capa-preview] [data-capa]");
    if (form && prevCapa) {
      var t;
      var titulo = form.querySelector("[name=titulo]"), autor = form.querySelector("[name=autor]"), isbn = form.querySelector("[name=isbn]");
      var ph = prevCapa.querySelector(".capa__ph-titulo"), pa = prevCapa.querySelector(".capa__ph-autor");
      var mudou = function () {
        prevCapa.dataset.isbn = isbn.value;
        if (ph) ph.textContent = titulo.value || "Novo livro";
        if (pa) pa.textContent = autor.value;
        clearTimeout(t); t = setTimeout(function () { Capas.atualizar(prevCapa); }, 600);
      };
      [titulo, autor, isbn].forEach(function (i) { if (i) i.addEventListener("input", mudou); });
    }
  }

  // ------------------------------------------------------------------
  // Avisos (flash)
  // ------------------------------------------------------------------
  function iniciarAvisos() {
    $$(".aviso").forEach(function (a) {
      var fechar = function () { a.classList.add("saindo"); setTimeout(function () { a.remove(); }, 300); };
      var b = a.querySelector(".aviso__fechar");
      if (b) b.addEventListener("click", fechar);
      if (a.classList.contains("aviso--ok")) setTimeout(fechar, 6000);
    });
  }

  function iniciar() {
    marcarPrazos();
    iniciarAvisos();
    iniciarFormularios();
    iniciarLista();
    Capas.observar();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar); else iniciar();
})();
