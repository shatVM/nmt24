import * as importConfig from "./dev/config.js";

const googleSignInContainer = document.getElementById("loginButtons");
const googleLoginUri = `${importConfig.api_url}/v1/auth/google`;

function renderGoogleSignInButton() {
  const googleIdentity = window.google?.accounts?.id;
  if (!googleSignInContainer || !googleIdentity) {
    console.error(
      "Google Identity Services is unavailable; sign-in button was not rendered."
    );
    return;
  }

  googleIdentity.initialize({
    client_id: importConfig.google_client_id,
    ux_mode: "redirect",
    login_uri: googleLoginUri,
    auto_select: false,
    context: "signin"
  });

  googleIdentity.renderButton(googleSignInContainer, {
    type: "standard",
    shape: "rectangular",
    theme: "outline",
    text: "signin_with",
    size: "large",
    locale: "uk",
    logo_alignment: "center",
    width: Math.min(googleSignInContainer.clientWidth || 400, 400)
  });
}

if (googleSignInContainer) {
  if (window.google?.accounts?.id) {
    renderGoogleSignInButton();
  } else {
    const googleIdentityScript = document.querySelector(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    if (googleIdentityScript) {
      googleIdentityScript.addEventListener("load", renderGoogleSignInButton, {
        once: true
      });
      googleIdentityScript.addEventListener(
        "error",
        () => console.error("Failed to load Google Identity Services."),
        { once: true }
      );
    } else {
      console.error("Google Identity Services script was not found.");
    }
  }
}