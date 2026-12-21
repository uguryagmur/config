#!/usr/bin/env bash
# Ralph loop outside pi - run it in its own tmux window, e.g. overnight.
#
#   ralph.sh [-n MAX] [-p PROMPT.md] [-m provider/model] [-t thinking] [-k MARKER] [-d LOGDIR]
#            [--protect PATH-GLOB]...
#
# Each iteration runs `pi -p` with a fresh context on the prompt file (re-read
# every time, so you can tune it while it runs). Stops on the completion marker,
# after 3 failed iterations in a row, at MAX, when $(dirname LOGDIR)/STOP exists,
# or (with --protect) after an iteration that changed a protected file.
# Exit status: 0 stopped by the marker or STOP, 1 stopped after 3 failed iterations,
# 3 MAX reached without the marker (the work is not done) or a protected file changed
# (nothing is reset; inspect the files and decide).
set -uo pipefail

max=25
prompt=PROMPT.md
model=""
thinking=""
marker="<promise>COMPLETE</promise>"
logdir="thoughts/ralph/$(date +%Y%m%d-%H%M)"
max_failures=3
protects=()

usage() { sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'; exit "${1:-0}"; }

# --protect is repeatable and long-only; pull it out before getopts handles the rest.
rest=()
while (($#)); do
    case $1 in
        --protect)
            [[ $# -ge 2 ]] || { echo "ralph: --protect needs a path glob" >&2; usage 2; }
            protects+=("$2"); shift 2 ;;
        --protect=*) protects+=("${1#*=}"); shift ;;
        *) rest+=("$1"); shift ;;
    esac
done
set -- ${rest[@]+"${rest[@]}"}
while getopts "n:p:m:t:k:d:h" opt; do
    case $opt in
        n) max=$OPTARG ;;
        p) prompt=$OPTARG ;;
        m) model=$OPTARG ;;
        t) thinking=$OPTARG ;;
        k) marker=$OPTARG ;;
        d) logdir=$OPTARG ;;
        h) usage 0 ;;
        *) usage 1 ;;
    esac
done

command -v pi >/dev/null || { echo "pi not found in PATH" >&2; exit 1; }
[[ -f $prompt ]] || { echo "prompt file not found: $prompt" >&2; exit 1; }
[[ $max =~ ^[1-9][0-9]*$ ]] || { echo "ralph: -n needs a positive number of iterations (got '$max')" >&2; usage 2; }
mkdir -p "$logdir"
stopfile="$(dirname "$logdir")/STOP"
sessions="$HOME/.pi/agent/orchestra/sessions/ralph-$(basename "$logdir")"

args=(-p --session-dir "$sessions")
[[ -n $model ]] && args+=(--model "$model")
[[ -n $thinking ]] && args+=(--thinking "$thinking")

# Nobody answers questions in an unattended loop (used by the orchestra extension's ask_parent).
export PI_ORCHESTRA_MODE=auto
export PI_ORCHESTRA_AUTO_ANSWER="Nobody can answer: this is an unattended ralph loop. Decide yourself (prefer the option that matches the specs and is easy to reverse), write the decision and why into the plan file, and continue."

echo "ralph: prompt=$prompt max=$max logs=$logdir   (stop: touch $stopfile)"
# one section per run, so log.md stays readable when the loop is restarted
printf '\n## run %s\n' "$(date '+%F %T')" >>"$logdir/log.md"
failures=0 exit_code=0
for ((i = 1; i <= max; i++)); do
    if [[ -f $stopfile ]]; then
        rm -f "$stopfile"
        echo "STOP file found - stopping."
        break
    fi
    log="$logdir/iter-$(printf %03d "$i").md"
    head_before=$(git rev-parse HEAD 2>/dev/null || true)
    start=$(date +%s)
    printf '\n\033[1;34m=== ralph %d/%d  %s ===\033[0m\n' "$i" "$max" "$(date '+%F %T')"

    task="$(cat "$prompt")

---
Ralph loop iteration $i of $max. You start with a fresh context: everything you know comes from the files above. Do ONE item, verify it, record progress in the plan, commit. Only if every item of the plan is complete and verified, end your final message with this exact line:
$marker"

    pi "${args[@]}" "$task" | tee "$log"
    status=${PIPESTATUS[0]}

    secs=$(($(date +%s) - start))
    commits=0
    if [[ -n $head_before ]]; then
        commits=$(git rev-list --count "$head_before..HEAD" 2>/dev/null || echo 0)
    fi
    printf -- '- %d: exit %d, %ds, +%s commits\n' "$i" "$status" "$secs" "$commits" >>"$logdir/log.md"

    if ((${#protects[@]})); then
        changed=$(
            {
                [[ -n $head_before ]] && git diff --name-only "$head_before" HEAD -- "${protects[@]}"
                git diff --name-only HEAD -- "${protects[@]}" 2>/dev/null || git diff --name-only -- "${protects[@]}"
                git ls-files --others --exclude-standard -- "${protects[@]}"
            } 2>/dev/null | sort -u
        )
        if [[ -n $changed ]]; then
            printf -- '- protected files changed: %s\n' "$(tr '\n' ' ' <<<"$changed")" >>"$logdir/log.md"
            echo "Protected files changed - stopping (nothing was reset):"
            sed 's/^/  /' <<<"$changed"
            echo "logs: $logdir"
            exit 3
        fi
    fi

    if grep -qF -- "$marker" "$log"; then
        echo "Completion marker found - done after $i iteration(s)."
        break
    fi
    if ((status != 0)); then
        ((failures++))
        echo "iteration failed (exit $status), $failures in a row"
        if ((failures >= max_failures)); then
            echo "$failures failed iterations in a row - stopping (the work is not finished)."
            exit_code=1
            break
        fi
    else
        failures=0
    fi
    if ((i == max)); then
        echo "iteration limit ($max) reached without the completion marker - the work is not finished."
        exit_code=3
    fi
done
echo "logs: $logdir"
exit "$exit_code"
