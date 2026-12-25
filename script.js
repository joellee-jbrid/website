/* ---------- Fade in ---------- */

// Blocks below the first screen fade in once, as they arrive.
if ("IntersectionObserver" in window) {
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add("fade-in");
      observer.unobserve(entry.target);
    }
  });

  document.querySelectorAll("[data-fade]").forEach((block) => {
    if (block.getBoundingClientRect().top > window.innerHeight) observer.observe(block);
  });
}

/* ---------- Project form ---------- */

const MESSAGES = {
  missing: "Please complete this field.",
  email: "Please enter a valid email address.",
  sent: "Thank you. We received your project details.",
  notSent: 'Your message was not sent. Please email <a href="mailto:joel.lee@jbrid.com">joel.lee@jbrid.com</a>.',
};

const form = document.getElementById("project-form");
const statusMessage = document.getElementById("form-status");
const submitButton = form.querySelector("button[type='submit']");
const requiredFields = [...form.querySelectorAll("[required]")];

let sending = false;

// Our own messages replace the browser's.
form.noValidate = true;

function findError(field) {
  const value = field.value.trim();
  if (!value) return MESSAGES.missing;
  if (field.type === "email" && (field.validity.typeMismatch || !/^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$/.test(value))) {
    return MESSAGES.email;
  }
  return "";
}

function showError(field) {
  const message = findError(field);
  const error = document.getElementById(`${field.id}-error`);
  error.textContent = message;
  error.hidden = !message;
  if (message) field.setAttribute("aria-invalid", "true");
  else field.removeAttribute("aria-invalid");
  return message;
}

// True only when the form service itself confirms that it accepted the message.
async function send(data) {
  const endpoint = form.dataset.endpoint.trim();
  if (!endpoint) return false;

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { Accept: "application/json" },
      body: data,
    });
    if (!response.ok) return false;
    const result = await response.json();
    return [result.ok, result.success].some((value) => value === true || value === "true");
  } catch {
    return false;
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (sending) return;

  statusMessage.textContent = "";
  const invalid = requiredFields.filter(showError);
  if (invalid.length) {
    invalid[0].focus();
    return;
  }

  sending = true;
  submitButton.setAttribute("aria-disabled", "true");

  const sent = await send(new FormData(form));
  if (sent) form.reset();
  statusMessage.innerHTML = sent ? MESSAGES.sent : MESSAGES.notSent;

  sending = false;
  submitButton.removeAttribute("aria-disabled");
});

// Once a field has an error, recheck it as it is corrected.
requiredFields.forEach((field) => {
  field.addEventListener("input", () => {
    if (field.hasAttribute("aria-invalid")) showError(field);
  });
});
