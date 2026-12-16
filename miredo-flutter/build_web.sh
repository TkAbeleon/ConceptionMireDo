#!/usr/bin/env bash
# Script de build et de serveur pour MireDo Flutter (Web)
# Usage: ./build_web.sh [build|serve|stop|restart]

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

PORT=8377
PID_FILE="/tmp/miredo_web_server.pid"
BUILD_DIR="build/web"

# Couleurs pour les messages
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

log_info() { echo -e "${GREEN}[INFO]${NC} $1"; }
log_warn() { echo -e "${YELLOW}[WARN]${NC} $1"; }
log_error() { echo -e "${RED}[ERROR]${NC} $1"; }

# Vérifier si le serveur tourne
is_server_running() {
    if [ -f "$PID_FILE" ]; then
        local pid=$(cat "$PID_FILE")
        if kill -0 "$pid" 2>/dev/null; then
            return 0
        else
            rm -f "$PID_FILE"
            return 1
        fi
    fi
    return 1
}

# Arrêter le serveur
stop_server() {
    if is_server_running; then
        local pid=$(cat "$PID_FILE")
        log_info "Arrêt du serveur (PID $pid)..."
        kill "$pid" 2>/dev/null || true
        rm -f "$PID_FILE"
        sleep 1
        log_info "Serveur arrêté."
    else
        log_warn "Aucun serveur en cours d'exécution."
    fi
}

# Builder le web
build_web() {
    log_info "Build Flutter Web..."
    flutter build web --release
    log_info "Build terminé : $BUILD_DIR"
}

# Démarrer le serveur
start_server() {
    if [ ! -d "$BUILD_DIR" ]; then
        log_error "Le dossier $BUILD_DIR n'existe pas. Lancez d'abord le build."
        exit 1
    fi

    if is_server_running; then
        log_warn "Le serveur tourne déjà sur le port $PORT."
        return 0
    fi

    log_info "Démarrage du serveur sur http://localhost:$PORT"
    cd "$BUILD_DIR"
    python3 -m http.server "$PORT" > /tmp/miredo_web_server.log 2>&1 &
    echo $! > "$PID_FILE"
    sleep 1

    if is_server_running; then
        log_info "Serveur démarré (PID $(cat "$PID_FILE"))."
        log_info "URL: http://localhost:$PORT"
        log_info "Logs: /tmp/miredo_web_server.log"
    else
        log_error "Échec du démarrage du serveur."
        exit 1
    fi
}

# Afficher les logs du serveur
tail_logs() {
    if [ -f /tmp/miredo_web_server.log ]; then
        tail -f /tmp/miredo_web_server.log
    else
        log_warn "Aucun log trouvé."
    fi
}

# Afficher l'aide
show_help() {
    echo "Usage: $0 [commande]"
    echo ""
    echo "Commandes :"
    echo "  build     Builder le projet Flutter pour le web (release)"
    echo "  serve     Démarrer le serveur HTTP sur http://localhost:$PORT"
    echo "  stop      Arrêter le serveur HTTP"
    echo "  restart   Redémarrer le serveur (stop + serve)"
    echo "  status    Vérifier si le serveur tourne"
    echo "  logs      Afficher les logs du serveur"
    echo "  all       Build + serve (par défaut)"
    echo ""
    echo "Exemples :"
    echo "  $0              # Build et démarre le serveur"
    echo "  $0 build        # Build uniquement"
    echo "  $0 serve        # Démarre le serveur (sans rebuild)"
    echo "  $0 stop         # Arrête le serveur"
    echo "  $0 restart      # Redémarre le serveur"
    echo "  $0 logs         # Affiche les logs"
}

# Commande principale
case "${1:-all}" in
    build)
        build_web
        ;;
    serve)
        start_server
        ;;
    stop)
        stop_server
        ;;
    restart)
        stop_server
        start_server
        ;;
    status)
        if is_server_running; then
            log_info "Serveur en cours d'exécution (PID $(cat "$PID_FILE"))."
            log_info "URL: http://localhost:$PORT"
        else
            log_warn "Serveur non démarré."
        fi
        ;;
    logs)
        tail_logs
        ;;
    all)
        build_web
        start_server
        ;;
    help|--help|-h)
        show_help
        ;;
    *)
        log_error "Commande inconnue : $1"
        show_help
        exit 1
        ;;
esac
