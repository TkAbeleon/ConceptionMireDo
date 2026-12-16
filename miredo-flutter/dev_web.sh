#!/bin/bash
# Script de développement web MireDo Flutter
# Lance le serveur en mode dev avec hot reload

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

# Port par défaut
PORT="${1:-8377}"

# Vérifier si Flutter est installé
if ! command -v flutter &> /dev/null; then
    echo "❌ Flutter n'est pas installé ou pas dans le PATH"
    exit 1
fi

# Couleurs pour les messages
green='\033[0;32m'
yellow='\033[1;33m'
red='\033[0;31m'
nc='\033[0m' # No Color

echo -e "${green}🚀 Mode développement web MireDo${nc}"
echo -e "${yellow}Port: $PORT${nc}"
echo ""

# Fonction pour arrêter proprement
cleanup() {
    echo -e "\n${yellow}⏹️  Arrêt du serveur...${nc}"
    if [ -n "$FLUTTER_PID" ]; then
        kill $FLUTTER_PID 2>/dev/null || true
        wait $FLUTTER_PID 2>/dev/null || true
    fi
    exit 0
}

trap cleanup SIGINT SIGTERM

# Lancer Flutter en mode dev web
# --web-port pour le port
# --web-hostname pour autoriser les connexions externes
# -d web-server pour le mode serveur web
flutter run -d web-server \
    --web-port=$PORT \
    --web-hostname=0.0.0.0 \
    --verbose &

FLUTTER_PID=$!

echo -e "${green}✅ Serveur démarré sur http://localhost:$PORT${nc}"
echo -e "${yellow}Hot reload activé : appuyez sur 'r' pour recharger, 'R' pour hot restart, 'q' pour quitter${nc}"
echo ""

# Attendre que l'utilisateur quitte
wait $FLUTTER_PID
