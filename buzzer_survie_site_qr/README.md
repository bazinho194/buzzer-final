# Buzzer Survie

Mini-site multijoueur en français : le maître du jeu voit le temps cumulé, les joueurs ne voient jamais le chronomètre.

## Règles implémentées
- Le maître crée une partie et choisit la limite (8 secondes par défaut).
- Les joueurs rejoignent avec le code affiché.
- Le maître lance la partie.
- Un seul joueur à la fois voit le bouton BUZZ activé.
- Le temps cumulé continue d'augmenter pendant le tour du joueur.
- Quand il buzze, le joueur suivant reprend à partir du temps cumulé.
- Si la limite est atteinte avant le buzz, le joueur actif est éliminé.
- Après une élimination, le maître peut lancer la manche suivante. Les joueurs encore en vie rejouent dans l'ordre de la liste.
- Le temps est calculé côté serveur, pas sur le téléphone des joueurs.

## Lancer sur un ordinateur
Nécessite Node.js 18 ou plus récent.

```bash
npm install
npm start
```
Ouvre ensuite http://localhost:3000.

Pour tester plusieurs téléphones sur le même Wi-Fi, ouvre `http://ADRESSE-IP-LOCALE-DE-L-ORDINATEUR:3000` sur chaque appareil (autorise le port 3000 dans le pare-feu si nécessaire).

## Mettre le site en ligne gratuitement
1. Crée un compte sur https://render.com.
2. Mets ce dossier dans un dépôt GitHub.
3. Dans Render, crée un **New Web Service** et connecte le dépôt.
4. Build command : `npm install`
5. Start command : `npm start`
6. Une fois déployé, partage l'URL Render. Les joueurs l'ouvrent sur leur téléphone.

## Notes
- Prototype de jeu : les parties sont conservées en mémoire sur le serveur et disparaissent si le serveur redémarre.
- Pour une utilisation publique/compétitive, il faudra ajouter une authentification du maître, une protection anti-abus et une persistance des parties.
- Le maître doit garder son onglet ouvert pendant la partie.
