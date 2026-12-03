#!/usr/bin/env python3
"""Export Claude Code session transcripts to Markdown, one file per session.

Reads the JSONL transcripts Claude Code stores for this project under
~/.claude/projects/<encoded-project-path>/ and writes
notes/YYYY-MM-DD-HHMM-<title-slug>-session-<id8>.md

By default a note is only (re)written when its transcript is newer than the
existing note, so the script can be re-run at any time.

Requires Python 3.9+, standard library only.

Usage:
    python3 scripts/sessions-to-notes.py                 # export all sessions
    python3 scripts/sessions-to-notes.py --tools         # include tool calls
    python3 scripts/sessions-to-notes.py --session 4f4e  # only matching ids
    python3 scripts/sessions-to-notes.py --force         # rewrite everything
"""

import argparse
import json
import re
import sys
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUT = REPO_ROOT / "notes"
TOOL_TEXT_LIMIT = 1500

# Tags Claude Code injects into user turns that are not part of what was typed.
NOISE_TAGS = (
    "system-reminder",
    "ide_opened_file",
    "ide_selection",
    "local-command-caveat",
    "local-command-stdout",
    "local-command-stderr",
    "command-message",
)
NOISE_RE = re.compile(
    r"<(%s)\b[^>]*>.*?</\1>" % "|".join(NOISE_TAGS), re.DOTALL
)
COMMAND_RE = re.compile(r"<command-name>(.*?)</command-name>", re.DOTALL)
COMMAND_ARGS_RE = re.compile(r"<command-args>(.*?)</command-args>", re.DOTALL)


def default_project_dir() -> Path:
    """~/.claude/projects/<repo path with '/' and '.' replaced by '-'>."""
    encoded = re.sub(r"[/.]", "-", str(REPO_ROOT))
    return Path.home() / ".claude" / "projects" / encoded


def parse_ts(value: Optional[str]) -> Optional[datetime]:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone()
    except ValueError:
        return None


def slugify(text: str, max_len: int = 50) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return slug[:max_len].rstrip("-") or "untitled"


def clean_user_text(text: str) -> str:
    """Strip injected context; render slash commands as '/name args'."""
    cmd = COMMAND_RE.search(text)
    if cmd:
        args = COMMAND_ARGS_RE.search(text)
        arg_text = args.group(1).strip() if args else ""
        return ("%s %s" % (cmd.group(1).strip(), arg_text)).strip()
    return NOISE_RE.sub("", text).strip()


def truncate(text: str, limit: int = TOOL_TEXT_LIMIT) -> str:
    if len(text) <= limit:
        return text
    return text[:limit] + "\n… (%d more chars)" % (len(text) - limit)


def fence(text: str, lang: str = "") -> str:
    ticks = "```"
    while ticks in text:
        ticks += "`"
    return "%s%s\n%s\n%s" % (ticks, lang, text.rstrip(), ticks)


def tool_use_summary(block: dict) -> str:
    name = block.get("name", "tool")
    inp = block.get("input") or {}
    detail = (
        inp.get("description")
        or inp.get("file_path")
        or inp.get("pattern")
        or inp.get("url")
        or inp.get("query")
        or inp.get("skill")
        or ""
    )
    line = "**🔧 %s**" % name
    if detail:
        line += " — %s" % str(detail).splitlines()[0]
    if name == "Bash" and inp.get("command"):
        line += "\n\n" + fence(truncate(inp["command"]), "sh")
    return line


def tool_result_text(block: dict) -> str:
    content = block.get("content")
    if isinstance(content, list):
        parts = [c.get("text", "") for c in content if c.get("type") == "text"]
        content = "\n".join(parts)
    return truncate(str(content or "").strip())


class Session:
    def __init__(self, path: Path):
        self.path = path
        self.session_id = path.stem
        self.title = ""  # type: str
        self.branch = ""  # type: str
        self.models = []  # type: List[str]
        self.start = None  # type: Optional[datetime]
        self.end = None  # type: Optional[datetime]
        self.entries = []  # type: List[Dict]
        self.first_prompt = ""  # type: str

    def note_time(self, ts: Optional[datetime]) -> None:
        if ts is None:
            return
        if self.start is None or ts < self.start:
            self.start = ts
        if self.end is None or ts > self.end:
            self.end = ts


def load_session(path: Path, with_tools: bool, with_thinking: bool) -> Session:
    s = Session(path)
    seen = set()
    custom_title = ""
    ai_title = ""

    with path.open(encoding="utf-8") as fh:
        for raw in fh:
            raw = raw.strip()
            if not raw:
                continue
            try:
                rec = json.loads(raw)
            except json.JSONDecodeError:
                continue

            rtype = rec.get("type")
            if rtype == "custom-title":
                custom_title = rec.get("customTitle") or custom_title
                continue
            if rtype == "ai-title":
                ai_title = rec.get("aiTitle") or ai_title
                continue
            if rtype == "summary" and not ai_title:
                ai_title = rec.get("summary") or ai_title
                continue
            if rtype not in ("user", "assistant"):
                continue
            if rec.get("isSidechain") or rec.get("isMeta"):
                continue
            uid = rec.get("uuid")
            if uid in seen:
                continue
            seen.add(uid)

            ts = parse_ts(rec.get("timestamp"))
            s.note_time(ts)
            if rec.get("gitBranch"):
                s.branch = rec["gitBranch"]

            msg = rec.get("message") or {}
            content = msg.get("content")
            if isinstance(content, str):
                content = [{"type": "text", "text": content}]
            if not isinstance(content, list):
                continue

            if rtype == "assistant":
                model = msg.get("model")
                if model and model != "<synthetic>" and model not in s.models:
                    s.models.append(model)

            for block in content:
                btype = block.get("type")
                kind = None
                text = ""
                if rtype == "user" and btype == "text":
                    text = clean_user_text(block.get("text", ""))
                    kind = "user"
                    if text and not s.first_prompt:
                        s.first_prompt = text
                elif rtype == "user" and btype == "tool_result" and with_tools:
                    text = tool_result_text(block)
                    kind = "tool_result"
                elif rtype == "assistant" and btype == "text":
                    text = block.get("text", "").strip()
                    kind = "assistant"
                elif rtype == "assistant" and btype == "tool_use" and with_tools:
                    text = tool_use_summary(block)
                    kind = "tool_use"
                elif rtype == "assistant" and btype == "thinking" and with_thinking:
                    text = block.get("thinking", "").strip()
                    kind = "thinking"
                if kind and text:
                    s.entries.append({"kind": kind, "text": text, "ts": ts})

    fallback = s.first_prompt.splitlines()[0][:80] if s.first_prompt else ""
    s.title = custom_title or ai_title or fallback or "Untitled session"
    return s


def render(s: Session) -> str:
    when = "?"
    if s.start:
        when = s.start.strftime("%Y-%m-%d %H:%M")
        if s.end:
            end_fmt = "%H:%M" if s.end.date() == s.start.date() else "%Y-%m-%d %H:%M"
            when += " – " + s.end.strftime(end_fmt)
        when += " " + (s.start.strftime("%Z") or "")

    lines = [
        "# %s" % s.title,
        "",
        "| | |",
        "|---|---|",
        "| Session | `%s` |" % s.session_id,
        "| When | %s |" % when.strip(),
    ]
    if s.branch:
        lines.append("| Branch | `%s` |" % s.branch)
    if s.models:
        lines.append("| Model | %s |" % ", ".join("`%s`" % m for m in s.models))
    lines.append("")

    last_kind = None
    for e in s.entries:
        kind, text, ts = e["kind"], e["text"], e["ts"]
        stamp = " · %s" % ts.strftime("%H:%M") if ts else ""
        if kind == "user":
            lines += ["---", "", "## 🧑 User%s" % stamp, "", text, ""]
        elif kind == "assistant":
            if last_kind not in ("assistant", "tool_use", "tool_result", "thinking"):
                lines += ["## 🤖 Claude%s" % stamp, ""]
            lines += [text, ""]
        elif kind == "thinking":
            if last_kind == "user":
                lines += ["## 🤖 Claude%s" % stamp, ""]
            lines += ["<details><summary>Thinking</summary>", "", text, "", "</details>", ""]
        elif kind == "tool_use":
            if last_kind == "user":
                lines += ["## 🤖 Claude%s" % stamp, ""]
            lines += [text, ""]
        elif kind == "tool_result":
            lines += [
                "<details><summary>Result</summary>",
                "",
                fence(text),
                "",
                "</details>",
                "",
            ]
        last_kind = kind

    return "\n".join(lines).rstrip() + "\n"


def note_name(s: Session) -> str:
    prefix = s.start.strftime("%Y-%m-%d-%H%M") if s.start else "undated"
    return "%s-%s-session-%s.md" % (prefix, slugify(s.title), s.session_id[:8])


def main(argv: Optional[List[str]] = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--project-dir", type=Path, default=default_project_dir(),
                    help="Claude Code project transcript folder (default: %(default)s)")
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT,
                    help="output folder (default: %(default)s)")
    ap.add_argument("--session", action="append", default=[],
                    help="only export sessions whose id starts with this (repeatable)")
    ap.add_argument("--tools", action="store_true",
                    help="include tool calls and (truncated) results")
    ap.add_argument("--thinking", action="store_true",
                    help="include assistant thinking blocks")
    ap.add_argument("--force", action="store_true",
                    help="rewrite notes even if they are up to date")
    args = ap.parse_args(argv)

    if not args.project_dir.is_dir():
        print("Transcript folder not found: %s" % args.project_dir, file=sys.stderr)
        return 1
    args.out.mkdir(parents=True, exist_ok=True)

    # Existing exports, keyed by short session id, so a renamed title replaces
    # the old file instead of leaving a duplicate.
    existing = {}  # type: Dict[str, Path]
    for p in args.out.glob("*-session-*.md"):
        existing[p.stem.rsplit("-session-", 1)[-1]] = p

    written = skipped = empty = 0
    for path in sorted(args.project_dir.glob("*.jsonl")):
        sid = path.stem
        if args.session and not any(sid.startswith(x) for x in args.session):
            continue
        old = existing.get(sid[:8])
        if old and not args.force and old.stat().st_mtime >= path.stat().st_mtime:
            skipped += 1
            continue

        session = load_session(path, args.tools, args.thinking)
        if not any(e["kind"] == "user" for e in session.entries):
            empty += 1
            continue

        target = args.out / note_name(session)
        if old and old != target:
            old.unlink()
        target.write_text(render(session), encoding="utf-8")
        written += 1
        print("wrote %s" % target.relative_to(REPO_ROOT) if REPO_ROOT in target.parents else target)

    print("done: %d written, %d up to date, %d empty" % (written, skipped, empty))
    return 0


if __name__ == "__main__":
    sys.exit(main())
