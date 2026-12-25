# UniFlow OAuth für MCP

ChatGPT und Claude können UniFlow über einen benutzerdefinierten Remote-MCP-Connector verbinden. Als Adresse `https://uniflow-jet.vercel.app/api/mcp` eintragen. Im OAuth-Dialog mit dem UniFlow-Konto anmelden und den angezeigten Zugriff erlauben.

## Einrichtung

Die Migration `20261225125050_uniflow_mcp_oauth.sql` muss nach der MCP-Grundmigration angewendet sein. Die Vercel-Variablen `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` und `UNIFLOW_MCP_ENABLED=true` bleiben serverseitig. Der Standard-Issuer ist `https://uniflow-jet.vercel.app`. Für eine andere Installation `UNIFLOW_OAUTH_ISSUER` und die öffentlich erreichbare HTTPS-Adresse setzen. Bei einer Änderung des Issuers müssen Clients neu verbinden.

Der Server veröffentlicht OAuth- und Ressourcenmetadaten, unterstützt dynamische Client-Registrierung, PKCE mit S256 und rotierende Refresh-Tokens. Zugriffstokens gelten eine Stunde. Refresh-Tokens gelten 30 Tage ab Ausgabe. Die Einwilligung wird mit der bestehenden UniFlow-Anmeldung erteilt.

## Berechtigungen

`workspace:read` erlaubt das Lesen von Modulen, Semestern und gespeicherten Terminen. `workspace:propose` erlaubt zusätzlich ungespeicherte Entwürfe. Private Notizen und Noten werden nicht ausgegeben. Änderungen am Workspace sind deaktiviert. Zugriffe lassen sich in den UniFlow-Einstellungen widerrufen.

Die Verfügbarkeit benutzerdefinierter Connectoren hängt vom jeweiligen ChatGPT- oder Claude-Konto und dessen Einstellungen ab. Die Verbindung wird im jeweiligen KI-Client hinzugefügt.

## Lokale Entwicklung

`npm run dev` stellt die API-Routen lokal bereit. Für lokale OAuth-Weiterleitungen `UNIFLOW_OAUTH_ISSUER` auf die lokale Origin setzen. Externe KI-Clients benötigen eine erreichbare HTTPS-Adresse. Server-Schlüssel ausschließlich in `.env.local` hinterlegen und nicht einchecken.
