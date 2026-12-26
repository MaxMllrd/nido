#!/bin/bash
# La copie de Nido où travaille le vrai OpenCode. Tourne dans une cage sans réseau et sans clé : l'IA a pu piéger les réglages git
# de sa copie, ils n'ont ici rien à atteindre. « /depot » (ce que le facteur a pris sur GitHub) est en lecture seule.
#   creer <départ>                      met la copie en place, si elle n'existe pas
#   relever <arbre connu>               ce qui est écrit, en patch depuis main, enregistré ou non dans un commit
#   reprendre <envoyé> <cible> <arbre>  passe sur la nouvelle version sans perdre ce qui n'est pas encore envoyé
#   dire                                écrit l'état de l'envoi (entrée) et les consignes, là où OpenCode les lit
set -euo pipefail
projets=/travail/projets
nido=$projets/nido
export GIT_CONFIG_NOSYSTEM=1 GIT_TERMINAL_PROMPT=0 GIT_AUTHOR_NAME=OpenCode GIT_AUTHOR_EMAIL=opencode@nido.invalid GIT_COMMITTER_NAME=OpenCode GIT_COMMITTER_EMAIL=opencode@nido.invalid

prendre() { # Rangé à part : les branches d'OpenCode ne bougent pas.
  git fetch -q --no-tags /depot/nido.git '+refs/heads/main:refs/nido/main'
  git fetch -q --no-tags /depot/nido.git '+refs/heads/opencode:refs/nido/opencode' 2>/dev/null || true
}
arbre() { # Tous les fichiers, tels qu'ils sont sur le disque. L'index d'OpenCode n'est pas touché.
  rm -f /tmp/index /tmp/index.lock
  cp "$(git rev-parse --git-path index)" /tmp/index 2>/dev/null || GIT_INDEX_FILE=/tmp/index git read-tree HEAD
  GIT_INDEX_FILE=/tmp/index git add -A
  GIT_INDEX_FILE=/tmp/index git write-tree
}
occupe() { # Une fusion ou un rebase en cours : pas un état à envoyer.
  local f; for f in MERGE_HEAD CHERRY_PICK_HEAD REVERT_HEAD rebase-merge rebase-apply index.lock; do [ ! -e "$(git rev-parse --git-path $f)" ] || return 0; done
  return 1
}

geste=$1; shift
case $geste in
  creer)
    [ ! -e "$nido" ] || exit 0
    rm -rf "$projets/.nido-neuf"
    git clone -q --no-tags -b main /depot/nido.git "$projets/.nido-neuf"
    cd "$projets/.nido-neuf"
    git config user.name OpenCode
    git config user.email opencode@nido.invalid
    git remote set-url origin https://github.com/Nido-LM/nido.git
    git switch -q --no-track -C opencode "$1"
    mv "$projets/.nido-neuf" "$nido"
    ;;
  relever)
    [ -e "$nido" ] || { echo absente; exit 0; }
    cd "$nido"
    [ -e .git ] || { echo absente; exit 0; }
    ! occupe || { echo occupe; exit 0; }
    [ "$(git symbolic-ref -q --short HEAD)" = opencode ] || { echo ailleurs; exit 0; }
    prendre
    a=$(arbre)
    base=$(git merge-base HEAD refs/nido/main)
    vide=0; [ "$a" != "$(git rev-parse "$base^{tree}")" ] || vide=1
    suit=0; ! git merge-base --is-ancestor refs/nido/opencode HEAD 2>/dev/null || suit=1
    echo "ok $base $a $vide $suit"
    [ "$a" = "$1" ] || git diff-tree -r -p --binary --full-index --no-renames --no-ext-diff --no-textconv --no-color "$base" "$a"
    ;;
  reprendre)
    cd "$nido"
    envoye=$1 cible=$2 attendu=$3
    ! occupe && [ "$(git symbolic-ref -q --short HEAD)" = opencode ] || { echo occupe; exit 0; }
    prendre
    [ "$(arbre)" = "$attendu" ] || { echo occupe; exit 0; } # OpenCode écrit en ce moment : au prochain passage.
    git cat-file -e "$envoye^{commit}" 2>/dev/null || envoye=$(git merge-base HEAD refs/nido/main)
    ici=$(git commit-tree "$attendu" -p "$envoye" -m ici)
    la=$cible
    # Une fusion « squash » ne garde pas le lien avec ce qui a été envoyé : on le refait, pour ne comparer que le neuf.
    git merge-base --is-ancestor "$envoye" "$cible" || la=$(git commit-tree "$cible^{tree}" -p "$envoye" -m la)
    neuf=$(git merge-tree --write-tree --no-messages "$ici" "$la") || { echo conflit; exit 0; }
    git update-ref "refs/nido/avant/$(date +%s)" "$(git commit-tree "$attendu" -p HEAD -m 'Avant la reprise de la nouvelle version')"
    git add -A
    git read-tree -m -u "$attendu" "$neuf"
    git update-ref refs/heads/opencode "$cible"
    git reset -q
    echo repris
    ;;
  dire)
    cat > "$projets/ENVOI.txt"
    consignes=/travail/maison/.config/opencode/AGENTS.md
    marque='<!-- Écrit par Nido. Enlève cette ligne pour garder ta version. -->'
    if [ ! -e "$consignes" ] || grep -qF "$marque" "$consignes"; then
      mkdir -p "$(dirname "$consignes")"
      { echo "$marque"; echo "$CONSIGNES"; } > "$consignes"
    fi
    ;;
esac
