# KI-Verbindungen über MCP

Unter Einstellungen → Deine KI verbinden lassen sich scoped Zugriffsschlüssel erstellen und widerrufen. Der Schlüssel wird einmal angezeigt. Er ist für Clients mit benutzerdefiniertem Bearer-Header vorgesehen. OAuth und eine direkte Einrichtung als ChatGPT-Connector werden noch nicht unterstützt.

## Einrichtung

1. Im SQL Editor des zugehörigen Supabase-Projekts `supabase/migrations/20261125_uniflow_mcp_preparation.sql` ausführen, sofern noch nicht angewendet.
2. In Vercel `SUPABASE_URL` und `SUPABASE_SERVICE_ROLE_KEY` ausschließlich serverseitig bereitstellen. Den Service-Role-Schlüssel niemals in eine VITE-Variable oder einen KI-Client übernehmen.
3. `UNIFLOW_MCP_ENABLED=true` für die gewünschte Umgebung setzen. Bei externen Browser-Clients zusätzlich `UNIFLOW_MCP_ALLOWED_ORIGINS` mit den exakten vertrauenswürdigen Origins setzen. Die eigene Website ist automatisch erlaubt. Danach den geänderten Server-Stand bereitstellen.
4. In den Einstellungen einen Schlüssel mit den gewünschten Rechten erstellen. Im kompatiblen Client die angezeigte Adresse und `Authorization: Bearer <Schlüssel>` verwenden.

Die Verwaltungsroute ist für angemeldete Konten verfügbar, sobald die Datenbank eingerichtet ist. Der MCP-Endpunkt bleibt bis zur Aktivierung der Umgebungsvariable deaktiviert. Schlüssel laufen nach 1–90 Tagen ab und lassen sich sofort widerrufen.

## Lokale Entwicklung

`npm run dev` startet auch die lokalen MCP-API-Routen. Für die serverseitigen Routen die oben genannten Supabase-Werte und bei Bedarf das Aktivierungsflag in `.env.local` setzen. Diese Datei nicht einchecken. Die bestehenden öffentlichen VITE-Supabase-Werte bleiben für die Anmeldung erforderlich.

## Umfang

Leserechte umfassen Module, Semester und gespeicherte Termine, Prüfungen, Hausaufgaben und Aufgaben. Private Notizen und Noten werden nicht ausgegeben. Terminserien werden als gespeicherte Definitionen geliefert. Die Daten eignen sich daher nicht zur verbindlichen Prüfung freier Zeitfenster.

Optional können Clients validierte Eintragsentwürfe anfordern. Entwürfe werden nicht gespeichert. Änderungen am Workspace sind über MCP weiterhin deaktiviert. Eine spätere Schreibfunktion benötigt eine Bestätigung in UniFlow und einen Schutz vor konkurrierenden Änderungen.

Die bestehenden DeepSeek-Funktionen für Empfehlungen und Schnelleingabe bleiben unverändert. Die MCP-Verbindung ist unabhängig davon.
