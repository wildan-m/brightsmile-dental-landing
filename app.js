/**
 * BrightSmile Dental - lead capture landing
 *
 * Responsibilities:
 *   1. Capture UTM + click-id parameters on landing and persist them so a
 *      returning visitor does not lose attribution if they bounce and come
 *      back directly.
 *   2. Populate hidden fields on the form from persisted attribution data.
 *   3. Validate + submit the form to the CRM endpoint as JSON.
 *   4. Replace the form with a thank-you state on success.
 *
 * The endpoint in CONFIG.endpoint is where a Salesforce Web-to-Lead or a
 * serverless proxy should live. See api/lead.example.js for a sample AWS
 * Lambda / Vercel Function proxy.
 */
(function () {
  "use strict";

  var CONFIG = {
    endpoint: "/api/lead",
    storageKey: "brightsmile_attribution_v1",
    trackedParams: [
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_term",
      "utm_content",
      "gclid",
      "fbclid",
    ],
  };

  // --- Attribution capture --------------------------------------------
  function readStoredAttribution() {
    try {
      var raw = localStorage.getItem(CONFIG.storageKey);
      return raw ? JSON.parse(raw) : null;
    } catch (err) {
      return null;
    }
  }

  function storeAttribution(data) {
    try {
      localStorage.setItem(CONFIG.storageKey, JSON.stringify(data));
    } catch (err) {
      // storage unavailable - fine to skip
    }
  }

  function buildAttribution() {
    var existing = readStoredAttribution() || {};
    var params = new URLSearchParams(window.location.search);
    var merged = Object.assign({}, existing);

    // First-touch wins: only write a UTM value if we do not already have one.
    CONFIG.trackedParams.forEach(function (key) {
      if (!existing[key] && params.has(key)) {
        merged[key] = params.get(key);
      }
    });

    if (!merged.first_seen_at) {
      merged.first_seen_at = new Date().toISOString();
    }
    merged.landing_page = window.location.href;
    merged.referrer = document.referrer || "";

    storeAttribution(merged);
    return merged;
  }

  // --- Form wiring ----------------------------------------------------
  function populateHiddenFields(form, attribution) {
    Object.keys(attribution).forEach(function (key) {
      var input = form.querySelector('input[name="' + key + '"]');
      if (input) {
        input.value = attribution[key] || "";
      }
    });
  }

  function validate(form) {
    var ok = true;
    form.querySelectorAll(".field").forEach(function (field) {
      field.classList.remove("invalid");
    });

    var required = form.querySelectorAll("[required]");
    required.forEach(function (el) {
      var value = el.value.trim();
      if (!value) {
        el.closest(".field").classList.add("invalid");
        ok = false;
        return;
      }
      if (el.type === "email" && !/.+@.+\..+/.test(value)) {
        el.closest(".field").classList.add("invalid");
        ok = false;
      }
      if (el.type === "tel" && value.replace(/\D/g, "").length < 7) {
        el.closest(".field").classList.add("invalid");
        ok = false;
      }
    });
    return ok;
  }

  function collectPayload(form) {
    var data = {};
    new FormData(form).forEach(function (value, key) {
      data[key] = typeof value === "string" ? value.trim() : value;
    });
    data.submitted_at = new Date().toISOString();
    data.user_agent = navigator.userAgent;
    return data;
  }

  function setStatus(el, message, kind) {
    el.textContent = message;
    el.classList.remove("success", "error");
    if (kind) el.classList.add(kind);
  }

  function showThanks(form) {
    form.innerHTML =
      '<div style="text-align:center;padding:20px 0;">' +
      '<div style="font-size:42px;margin-bottom:8px;">&#10003;</div>' +
      '<h3 style="margin:0 0 6px;">You are booked.</h3>' +
      '<p style="color:#475569;margin:0;">' +
      "A coordinator will call you within one business hour to confirm your time." +
      "</p></div>";
  }

  function onReady(fn) {
    if (document.readyState !== "loading") fn();
    else document.addEventListener("DOMContentLoaded", fn);
  }

  onReady(function () {
    var form = document.getElementById("leadForm");
    if (!form) return;

    var attribution = buildAttribution();
    populateHiddenFields(form, attribution);

    var statusEl = document.getElementById("formStatus");
    var submitBtn = document.getElementById("submitBtn");

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      setStatus(statusEl, "", "");

      // Honeypot - if "company" is filled, it is a bot. Silently drop.
      var honeypot = form.querySelector('input[name="company"]');
      if (honeypot && honeypot.value) {
        showThanks(form);
        return;
      }

      if (!validate(form)) {
        setStatus(statusEl, "Please check the highlighted fields.", "error");
        return;
      }

      var payload = collectPayload(form);
      submitBtn.disabled = true;
      submitBtn.textContent = "Sending...";

      fetch(CONFIG.endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
        .then(function (res) {
          if (!res.ok) throw new Error("Submit failed: " + res.status);
          return res.json().catch(function () { return {}; });
        })
        .then(function () {
          try {
            window.dispatchEvent(
              new CustomEvent("brightsmile:lead", { detail: payload })
            );
          } catch (err) { /* best effort */ }
          showThanks(form);
        })
        .catch(function (err) {
          submitBtn.disabled = false;
          submitBtn.textContent = "Book my free consultation";
          setStatus(
            statusEl,
            "Something went wrong. Please try again or call us.",
            "error"
          );
          if (window.console) console.error(err);
        });
    });
  });
})();
