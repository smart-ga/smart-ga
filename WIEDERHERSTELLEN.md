# Vollständige Website wiederherstellen

Die vollständige SMART GA Website ist im Branch `website-vollversion` gesichert
(Stand vom 18.12.2026). Zur Zeit zeigt die Website nur die Seite
„Website im Aufbau / Unternehmen in Gründung“ (Vorlage: `tools/coming-soon.html`).

Wiederherstellen:

    git checkout main
    git checkout website-vollversion -- .
    git commit -m "Vollständige Website wieder online"
    git push origin main
