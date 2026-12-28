#!/bin/zsh -il
# Double-click to start AD Tool. It closes a copy that is already running, builds the newest version and opens it.
# The shell is interactive (-i) so that a Node installed with nvm is found.
cd "${0:A:h}" || exit 1
address=http://localhost:4317

old=$(lsof -a -c node -i tcp:4317 -sTCP:LISTEN -t)
if [[ -n $old ]]; then
  echo "Closing the copy that was already running..."
  kill ${(f)old}
  while lsof -a -c node -i tcp:4317 -sTCP:LISTEN -t >/dev/null; do sleep 0.2; done
fi

if [[ ! node_modules/.package-lock.json -nt package.json ]]; then npm install || exit 1; fi

# Open the page once the app answers. Give up after a minute.
( for i in {1..120}; do
    curl -fs -o /dev/null $address && exec open $address
    sleep 0.5
  done ) &!

echo "Starting AD Tool. Keep this window open while you use it."
npm start
