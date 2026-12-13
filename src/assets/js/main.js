/* LightLearnTech – progressive enhancement only. The site works without JavaScript. */
(function () {
  "use strict";

  var desktop = window.matchMedia("(min-width: 1024px)");

  /* ---------- Menu button (phones and tablets) ---------- */
  var toggle = document.querySelector(".nav-toggle");
  var nav = document.getElementById("site-nav");
  var dropdowns = Array.prototype.slice.call(document.querySelectorAll("[data-dropdown]"));

  function setMenu(open) {
    if (!toggle || !nav) return;
    toggle.setAttribute("aria-expanded", String(open));
    nav.classList.toggle("is-open", open);
    toggle.querySelector(".nav-toggle__label").textContent = open ? "Close" : "Menu";
    if (!open) closeAll();
  }

  /* ---------- Dropdowns: open on hover (CSS) and on tap or click (here) ---------- */
  function setDropdown(item, open) {
    var btn = item.querySelector(".nav-link");
    item.classList.toggle("is-open", open);
    item.classList.toggle("is-closed", !open);
    btn.setAttribute("aria-expanded", String(open));
  }
  function closeAll(except) {
    dropdowns.forEach(function (d) { if (d !== except) setDropdown(d, false); });
  }

  dropdowns.forEach(function (item) {
    var btn = item.querySelector(".nav-link");
    btn.addEventListener("click", function () {
      var open = !item.classList.contains("is-open");
      closeAll(item);
      setDropdown(item, open);
    });
    // After the pointer leaves, let hover work normally again
    item.addEventListener("mouseleave", function () {
      if (!desktop.matches) return;
      if (!item.contains(document.activeElement)) setDropdown(item, false);
      item.classList.remove("is-closed");
    });
    item.addEventListener("mouseenter", function () {
      if (desktop.matches) btn.setAttribute("aria-expanded", "true");
    });
    item.addEventListener("focusout", function (e) {
      if (desktop.matches && !item.contains(e.relatedTarget)) { setDropdown(item, false); item.classList.remove("is-closed"); }
    });
  });

  if (toggle && nav) {
    toggle.addEventListener("click", function () {
      setMenu(toggle.getAttribute("aria-expanded") !== "true");
    });
    nav.addEventListener("click", function (e) {
      if (e.target.closest("a")) setMenu(false);
    });
  }

  document.addEventListener("click", function (e) {
    if (!e.target.closest("[data-dropdown]") && desktop.matches) closeAll();
  });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    var openItem = dropdowns.filter(function (d) { return d.classList.contains("is-open"); })[0];
    if (openItem) { setDropdown(openItem, false); openItem.querySelector(".nav-link").focus(); return; }
    if (toggle && toggle.getAttribute("aria-expanded") === "true") { setMenu(false); toggle.focus(); }
  });
  desktop.addEventListener("change", function () { setMenu(false); closeAll(); dropdowns.forEach(function (d) { d.classList.remove("is-closed"); }); });

  /* ---------- Gentle fade-in on scroll ---------- */
  var reveals = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window && reveals.length) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add("is-in"); io.unobserve(en.target); }
      });
    }, { rootMargin: "0px 0px -8% 0px" });
    reveals.forEach(function (el) { io.observe(el); });
  } else {
    reveals.forEach(function (el) { el.classList.add("is-in"); });
  }

  /* ---------- Gallery: filters and a large view with caption ---------- */
  var gallery = document.querySelector("[data-gallery]");
  if (gallery) {
    var items = Array.prototype.slice.call(gallery.querySelectorAll("[data-category]"));
    var filters = document.querySelectorAll("[data-filter]");
    filters.forEach(function (f) {
      f.addEventListener("click", function () {
        var cat = f.getAttribute("data-filter");
        filters.forEach(function (o) { o.setAttribute("aria-pressed", String(o === f)); });
        items.forEach(function (it) {
          it.hidden = !(cat === "all" || it.getAttribute("data-category").split(" ").indexOf(cat) > -1);
        });
      });
    });

    var box = document.querySelector("[data-lightbox]");
    if (box && typeof box.showModal === "function") {
      var stage = box.querySelector("[data-lightbox-stage]");
      var caption = box.querySelector("[data-lightbox-caption]");
      var current = 0;
      var visible = function () { return items.filter(function (i) { return !i.hidden; }); };
      var show = function (idx) {
        var list = visible();
        if (!list.length) return;
        current = (idx + list.length) % list.length;
        var it = list[current];
        stage.innerHTML = "";
        var fig = it.querySelector(".photo").cloneNode(true);
        stage.appendChild(fig);
        caption.innerHTML = it.querySelector("[data-caption]").innerHTML;
      };
      items.forEach(function (it) {
        it.querySelector("button").addEventListener("click", function () {
          show(visible().indexOf(it));
          box.showModal();
        });
      });
      box.querySelector("[data-prev]").addEventListener("click", function () { show(current - 1); });
      box.querySelector("[data-next]").addEventListener("click", function () { show(current + 1); });
      box.querySelector("[data-close]").addEventListener("click", function () { box.close(); });
      box.addEventListener("click", function (e) { if (e.target === box) box.close(); });
      box.addEventListener("keydown", function (e) {
        if (e.key === "ArrowLeft") show(current - 1);
        if (e.key === "ArrowRight") show(current + 1);
      });
    }
  }

  /* ---------- Contact form ---------- */
  var THROTTLE_MS = 30000;
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  function labelText(field) {
    var label = field.form.querySelector('label[for="' + field.id + '"]');
    return label ? label.textContent.replace(/\*|\(required\)/g, "").trim() : field.name;
  }
  function validateField(field) {
    var v = (field.value || "").trim();
    var name = labelText(field).toLowerCase();
    if (field.required && !v) {
      return field.tagName === "SELECT" ? "Choose a " + name + "." : "Enter your " + name + ".";
    }
    if (v && field.type === "email" && !EMAIL_RE.test(v)) {
      return "Enter an email address in the correct format, like name@example.com.";
    }
    return "";
  }
  function showError(field, message) {
    var err = field.closest(".field") && field.closest(".field").querySelector(".field__error");
    if (!err) return;
    err.textContent = message;
    err.hidden = !message;
    if (message) field.setAttribute("aria-invalid", "true"); else field.removeAttribute("aria-invalid");
  }
  function fieldsOf(form) {
    return Array.prototype.filter.call(form.elements, function (el) {
      return el.name && el.type !== "hidden" && el.name !== "bot-field" && el.tagName !== "BUTTON";
    });
  }

  function enhance(form) {
    var wrap = form.closest("[data-form-wrap]");
    var summary = form.querySelector("[data-error-summary]");
    var status = form.querySelector("[data-status]");
    var submit = form.querySelector("[data-submit]");
    var success = wrap.querySelector("[data-success]");
    var subject = form.querySelector("[data-subject]");
    var baseSubject = subject ? subject.value : "";
    var submitText = submit.textContent;

    form.setAttribute("novalidate", "");

    // Pre-select a subject from the URL, e.g. /contact/?enquiry=Support
    var params = new URLSearchParams(window.location.search);
    form.querySelectorAll("[data-prefill]").forEach(function (select) {
      var wanted = (params.get(select.getAttribute("data-prefill")) || "").toLowerCase();
      if (!wanted) return;
      Array.prototype.forEach.call(select.options, function (opt) {
        if (opt.value.toLowerCase() === wanted) select.value = opt.value;
      });
    });

    form.addEventListener("focusout", function (e) {
      if (e.target.getAttribute("aria-invalid") === "true") showError(e.target, validateField(e.target));
    });
    form.addEventListener("change", function (e) {
      if (e.target.getAttribute("aria-invalid") === "true") showError(e.target, validateField(e.target));
    });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      status.textContent = "";
      status.classList.remove("is-error");

      var errors = [];
      fieldsOf(form).forEach(function (f) {
        var msg = validateField(f);
        showError(f, msg);
        if (msg) errors.push({ field: f, msg: msg });
      });

      var list = summary.querySelector("ul");
      list.innerHTML = "";
      if (errors.length) {
        errors.forEach(function (er) {
          var li = document.createElement("li");
          var a = document.createElement("a");
          a.href = "#" + er.field.id;
          a.textContent = er.msg;
          a.addEventListener("click", function (ev) { ev.preventDefault(); er.field.focus(); });
          li.appendChild(a);
          list.appendChild(li);
        });
        summary.hidden = false;
        summary.focus();
        return;
      }
      summary.hidden = true;

      var key = "llt-sent-" + form.name;
      var last = 0;
      try { last = Number(sessionStorage.getItem(key)) || 0; } catch (err) { /* storage blocked */ }
      if (Date.now() - last < THROTTLE_MS) {
        status.textContent = "You have just sent a message. Please wait a moment before sending another.";
        status.classList.add("is-error");
        return;
      }

      var type = form.querySelector('[name="enquiry_type"]');
      if (subject && type && type.value) subject.value = baseSubject + " (" + type.value + ")";

      submit.disabled = true;
      submit.textContent = "Sending…";

      fetch("/", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams(new FormData(form)).toString()
      })
        .then(function (res) {
          if (!res.ok) throw new Error("HTTP " + res.status);
          try { sessionStorage.setItem(key, String(Date.now())); } catch (err) { /* ignore */ }
          form.reset();
          form.hidden = true;
          success.hidden = false;
          success.focus();
        })
        .catch(function () {
          var email = document.querySelector('.contact-panel a[href^="mailto:"]');
          status.textContent = "Sorry, your message could not be sent. Please try again" +
            (email ? ", or email us at " + email.textContent.trim() : "") + ".";
          status.classList.add("is-error");
        })
        .finally(function () {
          submit.disabled = false;
          submit.textContent = submitText;
        });
    });
  }

  document.querySelectorAll("form[data-enhanced-form]").forEach(enhance);
})();
