<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex,nofollow" />
    <title>Store admin · Keshav With Velo</title>
    <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='9' fill='%23db1233'/%3E%3Cpath d='M5 7h6l5 12 5-12h6l-8 18h-6z' fill='white'/%3E%3C/svg%3E" />
    <script>
      // Pages serves the store at /admin without the API's private admin asset directory.
      if (/^(?:www\.)?keshavwithvelo\.in$|^(?:[a-f0-9]{8}\.)?keshavwithvelo\.pages\.dev$/.test(location.hostname))
        location.replace("https://api.keshavwithvelo.in/admin/");
    </script>
    <link rel="stylesheet" href="admin.css?v=reissue10" />
    <script defer src="admin.js?v=store11"></script>
  </head>
  <body>
    <header>
      <div>
        <strong><svg width="37" height="26" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 52 32" fill="#fff"><path d="M10 2h8L8 30H0zm12 0h10L17 15l6 15h-9L9 15zm10 0h8l-7 14-5 9-4-10zm12 0h8L34 30h-9z"/></svg>Keshav With Velo <span>Admin</span></strong
        ><a id="site" href="https://keshavwithvelo.in/">Visit store ↗</a
        ><button id="signout" hidden>Sign out</button>
      </div>
    </header>
    <main>
      <form id="login" hidden>
        <small id="loginBadge">Velo 400X</small>
        <h1 id="loginTitle">Store admin.</h1>
        <p id="loginIntro">Sign in with your admin email and password to manage licenses and releases.</p>
        <button type="button" hidden id="local" class="primary">Open local dashboard</button>
        <fieldset id="credentials">
          <label>Admin email<input type="email" name="email" required autocomplete="username" /></label>
          <label><span id="passwordLabel">Password</span>
            <input type="password" name="password" required minlength="8" autocomplete="current-password" />
          </label>
          <label id="confirmLabel" hidden>Confirm local password
            <input type="password" id="confirm" disabled required minlength="8" autocomplete="new-password" />
          </label>
          <button class="primary" id="submitLogin" type="submit">Sign in</button>
        </fieldset>
        <button type="button" hidden id="configure">Set up local sign-in</button>
        <button type="button" hidden id="retry">Retry connection</button>
        <div id="liveChoice" hidden>
          <p>Managing real orders and licenses?</p>
          <a href="https://api.keshavwithvelo.in/admin/" rel="noopener noreferrer" target="_blank">Open live admin ↗</a>
        </div>
      </form>
      <noscript>Enable JavaScript to open the admin dashboard.</noscript>
      <section id="desk" hidden>
        <nav aria-label="Admin sections"></nav>
        <div class="bar">
          <h1 id="title"></h1>
          <button id="reload">↻ Refresh</button>
        </div>
        <div id="workspace"></div>
      </section>
      <div role="status" hidden id="status"></div>
    </main>
  </body>
</html>
