# UniFlow OAuth für MCP

ChatGPT und Claude können UniFlow über einen benutzerdefinierten Remote-MCP-Connector verbinden. Als Adresse `https://uniflow-jet.vercel.app/api/mcp` eintragen. Im OAuth-Dialog mit dem UniFlow-Konto anmelden und den angezeigten Zugriff erlauben.

## Einrichtung

Nach der MCP-Grundmigration zuerst `20261225125050_uniflow_mcp_oauth.sql` und danach `20261225141000_uniflow_mcp_planning.sql` und `20261226123527_uniflow_extended_planning.sql` anwenden. Die Vercel-Variablen `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` und `UNIFLOW_MCP_ENABLED=true` bleiben serverseitig. Der Standard-Issuer ist `https://uniflow-jet.vercel.app`. Für eine andere Installation `UNIFLOW_OAUTH_ISSUER` und die öffentlich erreichbare HTTPS-Adresse setzen. Bei einer Änderung des Issuers müssen Clients neu verbinden.

Der Server veröffentlicht OAuth- und Ressourcenmetadaten, unterstützt dynamische Client-Registrierung, PKCE mit S256 und rotierende Refresh-Tokens. Zugriffstokens gelten eine Stunde. Refresh-Tokens gelten 30 Tage ab Ausgabe. Die Einwilligung wird mit der bestehenden UniFlow-Anmeldung erteilt.

## Berechtigungen

`workspace:read` erlaubt Lesen und Kalenderabfragen. `workspace:propose` erzeugt ungespeicherte Entwürfe. Für dauerhafte Änderungen muss der Client `workspace:read workspace:write` anfordern und die angemeldete Person im OAuth-Dialog „Lesen und Bearbeiten erlauben“ auswählen. Vorhandene Lesetokens bleiben beim Aktualisieren auf Lesen beschränkt. Im Client neu verbinden und die Werkzeuge neu laden. In UniFlow lassen sich Zugriffe widerrufen. Bestehende Planungsrechte bleiben auf ihren bisherigen Umfang beschränkt. `extendedAccess: true` zeigt die neue Einwilligung an. Noten, Notizen und Online-Links werden in Listen nur auf ausdrückliche Anfrage mit `includePrivate: true` übertragen. Bilddateien gibt die Schnittstelle nicht zurück.

## Planung mit Dot

1. Module, Semester, LP-Ziele und Einträge mit `uniflow_list_*` laden. Die Antwort enthält `revision` und `canWrite`. Mit `uniflow_list_calendar` höchstens 62 Tage pro Abfrage auflösen. Bei weiteren Ergebnissen `nextOffset` verwenden. Termine und Fristen gelten in Berliner Ortszeit.
2. Mit `uniflow_save_*` anlegen oder über die konkrete ID einzelne Felder ändern. Aufgaben, Hausaufgaben und Prüfungen über `completed` abschließen oder wieder öffnen. Mit `alternativeOf` eine weitere Prüfungsoption oder Veranstaltungsgruppe anlegen. Bei Prüfungen den gewünschten Versuch mit `choose` auswählen.
3. Für einzelne Vorkommen `eventId` und `origin` aus dem Kalender verwenden. `uniflow_change_occurrence` unterstützt Verschieben, Ausfall, Wiederherstellen, Pausieren und Gruppenwechsel. `single` gilt einmal, `future` ab diesem Vorkommen. Bei Gruppenwechseln werden gemeinsame Wochen berücksichtigt. `uniflow_record_visit` speichert Besuch und Verständnis getrennt für denselben Wocheninhalt aller Alternativgruppen.
4. Zum Löschen mit `uniflow_delete` die Art und ID angeben. Bei Terminen ausdrücklich zwischen einzeln, ab Datum und gesamter Reihe wählen. Semester mit verknüpften Terminen oder Prüfungen bleiben geschützt. Beim Löschen eines leeren Semesters entfallen die betreffenden Modulzuordnungen.
5. Schreibaufrufe der Reihe nach senden und jeweils die letzte `revision` übernehmen. Nur `saved: true` bestätigt das Speichern. Nach Konflikten oder unklaren Antworten den Stand erneut lesen. Die App übernimmt Änderungen beim Fokuswechsel und kontrolliert im Vordergrund alle 30 Sekunden die externe Revision. Bei parallelen lokalen Änderungen ist vor dem Übernehmen des Cloud-Stands ein lokales Backup möglich.

Die Verfügbarkeit benutzerdefinierter Connectoren hängt vom jeweiligen ChatGPT- oder Claude-Konto und dessen Einstellungen ab. Die Verbindung wird im jeweiligen KI-Client hinzugefügt.

## Lokale Entwicklung

`npm run dev` stellt die API-Routen lokal bereit. Für lokale OAuth-Weiterleitungen `UNIFLOW_OAUTH_ISSUER` auf die lokale Origin setzen. Externe KI-Clients benötigen eine erreichbare HTTPS-Adresse. Server-Schlüssel ausschließlich in `.env.local` hinterlegen und nicht einchecken.

## Lernplan und Lernsessionen

`uniflow_list_study_plan` liefert die berechneten Tagespakete, Einstellungen, Hinweise und den laufenden Timer für einen Zeitraum von bis zu 62 Tagen. Der Plan wird aus dem aktuellen Lernstand ab heute berechnet.

`uniflow_set_study_plan` ändert die Planungseinstellungen. `uniflow_list_learning_sessions` listet gespeicherte Sessions. Mit `uniflow_save_learning_session` lassen sie sich erstellen und bearbeiten, mit `uniflow_delete_learning_session` löschen. Lernzeitpunkte werden mit den zugehörigen Punkten synchronisiert.

`uniflow_study_timer` startet, pausiert, setzt fort, beendet oder verwirft den gemeinsamen Timer. Beim Beenden wird mit der angegebenen Bewertung eine Session gespeichert. Änderungen benötigen `workspace:write` und die aktuelle Revision. Nach einem Konflikt den Stand erneut lesen.

## Erweiterte Planung

Bei vollständiger Freigabe bietet UniFlow 34 Werkzeuge an. Leserechte allein liefern sieben. Die Freigabe gilt pro Verbindung, auch nach einer Token-Erneuerung. Fordert der Client ausschließlich Lesen an, bietet der Dialog keine Erweiterung an.

- `list_degrees` liefert die nach LP gewichtete Durchschnittsnote aus gezählten bestandenen oder anerkannten Modulen mit numerischer Note. Studiengänge mit `save_degree` anlegen oder ändern und mit einem passenden Semester aktivieren. Nur leere inaktive Studiengänge lassen sich löschen.
- `save_module` akzeptiert Noten und kompakte Bilddaten oder die ID eines Moduls mit bestehendem Titelbild. `save_event` mit `personal: true` und ohne Modul erzeugt einen privaten Termin im Semester. Diese Termine zählen bei der Freizeitsuche, aber nicht bei der Uni-Routine.
- `save_task_series` erzeugt bis zu 366 einzeln abschließbare Aufgaben. Beim Bearbeiten und Löschen bestehender Serien sind die konkrete Aufgaben-ID und der Umfang erforderlich.
- `list_lessons` und `set_lesson` verwalten Themen, Aufwand, Wiederholung und Prüfungsstoff. Für einen festen Termin `save_study_block` mit Beginn und Ende verwenden. Für die Verlegung einer Empfehlung auch lessonKey, target und examId aus dem Plan angeben. Bei der Erfassung die ID des festen Blocks als scheduledKey angeben. maxMinutesPerDay begrenzt die automatische Planung, 0 entfernt das Limit.
- `get_statistics`, `list_activity` und `set_daily_goal` liefern Fortschritt und Wochenroutine bzw. ändern das Punkteziel.
- `batch` nimmt 1–40 JSON-Zeichenketten mit tool und args entgegen. Der Werkzeugname enthält das Präfix uniflow_. Die Revision steht nur auf der obersten Ebene. dryRun prüft die Änderungen ohne Speicherung. Eine fehlgeschlagene Operation verwirft den gesamten Entwurf.
- `undo_batch` braucht die bestätigte Revision und dasselbe Zugriffstoken. Das Zeitfenster beträgt maximal 30 Minuten. Die nächste Speicherung, ein Tokenwechsel oder Widerruf entfernt die Rücksetzversion. Die Rücksetzversion ist für normale App-Konten nicht direkt lesbar.
