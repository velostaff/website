<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex,nofollow" />
    <title>Store admin · Keshav With Velo</title>
    <link rel="icon" href="data:image/svg+xml,%3Csvg%20xmlns%3D'http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg'%20viewBox%3D'0%200%2064%2064'%3E%3Crect%20width%3D'64'%20height%3D'64'%20rx%3D'14'%20fill%3D'%2319191d'%2F%3E%3Cpath%20fill%3D'white'%20transform%3D'translate(6%2016)'%20d%3D'M10%202h8L8%2030H0zm12%200h10L17%2015l6%2015h-9L9%2015zm10%200h8l-7%2014-5%209-4-10zm12%200h8L34%2030h-9z'%2F%3E%3C%2Fsvg%3E" />
    <script>
      // Pages serves the store at /admin without the API's private admin asset directory.
      if (/^(?:www\.)?keshavwithvelo\.in$|^(?:[a-f0-9]{8}\.)?keshavwithvelo\.pages\.dev$/.test(location.hostname))
        location.replace("https://api.keshavwithvelo.in/admin/");
    </script>
    <link rel="stylesheet" href="admin.css?v=desk10" />
    <script defer src="traffic-admin.js?v=3"></script>
    <script defer src="admin.js?v=desk10"></script>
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
        <div class="content">
          <div class="bar">
            <div><h1 id="title"></h1><p id="description"></p></div>
            <div class="toolbar">
              <button id="reload" aria-label="Refresh"></button>
              <button class="primary" id="issue" hidden>Create license</button>
            </div>
          </div>
          <div id="workspace"></div>
        </div>
      </section>
      <dialog id="licenseDialog" aria-labelledby="dialogHeading"></dialog>
      <div role="status" hidden id="status"></div>
    </main>
  </body>
</html>
