#!/bin/zsh
# 옛 버전에 «업데이트해 주세요» 화면을 보낸다(강제 업데이트).
# 사용: scripts/update-wall/publish.sh export <출력 폴더>              묶음만 만든다(ios·android)
#       scripts/update-wall/publish.sh send <출력 폴더> <플랫폼> <버전>…   그 버전들의 앱에 보낸다
# 🔴 스토어에서 받을 수 있는 최신 버전(지금 앱)의 번호를 넣으면 최신 사용자까지 막힌다 → app.json 버전 이상이면 멈춘다.
# 되돌리기: npx eas update:republish(앞 업데이트로) 또는 npx eas update:roll-back-to-embedded(앱에 들어 있던 것으로)
set -e
cd "${0:A:h}/../.."
export npm_config_cache=/private/tmp/npmcache_synclink
[[ -z "$(git status --porcelain -- index.js app.json)" ]] || { echo "index.js·app.json 에 저장 안 된 변경이 있습니다"; exit 1 }
# 끝나면(실패해도) 잠깐 바꾼 두 파일을 되돌린다
trap 'git checkout -q -- index.js app.json' EXIT
mode=$1; out=$2
case $mode in
  export)
    cp scripts/update-wall/index.js index.js
    for p in ios android; do npx expo export -p $p --output-dir $out/$p; done ;;
  send)
    platform=$3; shift 3
    current=$(git show HEAD:app.json | node -p 'JSON.parse(require("fs").readFileSync(0)).expo.version')
    for v in "$@"; do
      node -e 'const n=s=>s.split(".").reduce((a,x)=>a*1000+ +x,0);process.exit(n(process.argv[1])<n(process.argv[2])?0:1)' $v $current \
        || { echo "$v 은 지금 앱($current)보다 낮지 않아 보내지 않습니다"; exit 1 }
      node -e 'const fs=require("fs"),j=JSON.parse(fs.readFileSync("app.json"));j.expo.version=process.argv[1];fs.writeFileSync("app.json",JSON.stringify(j,null,2)+"\n")' $v
      npx eas update --branch production --platform $platform --input-dir $out/$platform --message "update wall $v" --non-interactive
    done ;;
  *) echo "export 또는 send"; exit 1 ;;
esac
