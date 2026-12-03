# Drone Vision System — developer Makefile
#
#   make help          list targets
#   make setup         create .venv + install Python and Node deps
#   make start         launch the Electron app (spawns engine.py)
#
# Override any variable on the command line, e.g.
#   make train EPOCHS=50 DEVICE=mps MODEL=yolov8m.pt
#   make smoke VIDEO=sample.mp4

SHELL := /bin/bash
.DEFAULT_GOAL := help

# ---------------------------------------------------------------- platform ---
VENV ?= .venv
ifeq ($(OS),Windows_NT)
  VENV_BIN   := $(VENV)/Scripts
  PY_BOOT    ?= python
  PY         := $(VENV_BIN)/python.exe
else
  VENV_BIN   := $(VENV)/bin
  PY_BOOT    ?= python3
  PY         := $(VENV_BIN)/python
endif
PIP := $(PY) -m pip
NPM ?= npm

# Node targets (install-node, start, dev) run on the host when npm is
# installed; otherwise they run the same thing in podman (UI viewed in the
# browser via noVNC).
#   make start RUNTIME=podman   force podman even with Node installed
#   make start RUNTIME=host     force the host (fails without Node)
RUNTIME ?= $(if $(shell command -v $(NPM) 2>/dev/null),host,podman)

ENGINE_PORT := 5555

# ------------------------------------------------------------ train params ---
DATA     ?= configs/person_dump_tanker_dataset.yaml
MODEL    ?= yolo11m.pt
EPOCHS   ?= 100
IMGSZ    ?= 1280
BATCH    ?= 8
DEVICE   ?= 0
NAME     ?= person_dump_tanker_finetune
WEIGHTS  ?=
VIDEO    ?=

PY_SRC := engine.py detection training scripts

include podman.mk
include podman-run.mk
include dist.mk

.PHONY: help setup venv install install-py install-node start dev build typecheck engine \
        configs engine-keys web web-build web-cert \
        smoke smoke-fast validate-dataset auto-label fp-review \
        train train-custom train-ppe export-trt synthetic-dryrun dinov2-dryrun \
        lint fmt check kill-engine clean clean-runs distclean \
        hooks version

help: ## Show this help
	@awk 'BEGIN{FS=":.*##"; printf "\nUsage: make <target> [VAR=value]\n"} \
	     /^##@/ {printf "\n\033[1m%s\033[0m\n", substr($$0,5)} \
	     /^[a-zA-Z0-9_-]+:.*##/ {printf "  \033[36m%-24s\033[0m %s\n", $$1, $$2}' $(MAKEFILE_LIST)

##@ Setup
setup: install hooks ## Full setup: venv + Python deps + Node deps + git hooks

hooks: ## Enable auto-version/tag git hooks (scripts/git-hooks)
	git config core.hooksPath scripts/git-hooks
	@chmod +x scripts/git-hooks/* 2>/dev/null || true
	@echo "git hooks enabled: each commit bumps VERSION (BUMP=patch|minor|major|none) and tags v<version>"

version: ## Print current version
	@cat VERSION

venv: $(PY) ## Create the Python virtualenv
$(PY):
	$(PY_BOOT) -m venv $(VENV)
	$(PIP) install --upgrade pip wheel

install: install-py install-node ## Install all dependencies

install-py: $(PY) ## Install Python deps from requirements-python.txt
	$(PIP) install -r requirements-python.txt

install-node: ## Install Node deps (host npm, or podman if Node is missing)
ifeq ($(RUNTIME),podman)
	@echo "npm not found on host (or RUNTIME=podman): running npm install in podman"
	@$(MAKE) --no-print-directory podman-npm-update
else
	$(NPM) install
endif

##@ Run
start: ## Build and launch the app (host npm, or podman if Node is missing)
ifeq ($(RUNTIME),podman)
	@echo "npm not found on host (or RUNTIME=podman): running in podman"
	@$(MAKE) --no-print-directory podman-start
else
	$(NPM) start
endif

dev: ## Launch the app with hot reload (host npm, or podman if Node is missing)
ifeq ($(RUNTIME),podman)
	@echo "npm not found on host (or RUNTIME=podman): running in podman"
	@$(MAKE) --no-print-directory podman-dev
else
	$(NPM) run dev
endif

build: ## Build the Electron app (src/ -> out/)
	$(NPM) run build

engine: $(PY) ## Run the Python AI engine standalone (configs/engine.yaml; default 127.0.0.1:5555)
	$(PY) engine.py

kill-engine: ## Kill an orphaned engine holding port 5555
ifeq ($(OS),Windows_NT)
	powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort $(ENGINE_PORT) -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $$_.OwningProcess -Force }"
else
	-@pids=$$(lsof -ti tcp:$(ENGINE_PORT) 2>/dev/null); \
	  if [ -n "$$pids" ]; then echo "killing $$pids"; kill $$pids; else echo "port $(ENGINE_PORT) free"; fi
endif

##@ Services (web server / desktop / engine on separate PCs — see README)
configs: ## Create configs/{desktop,engine,web}.yaml from the examples (keeps existing files)
	@for f in desktop engine web; do \
	  if [ -f configs/$$f.yaml ]; then echo "configs/$$f.yaml exists"; \
	  else cp configs/$$f.example.yaml configs/$$f.yaml && echo "created configs/$$f.yaml"; fi; done

engine-keys: $(PY) ## Print a CurveZMQ keypair for engine.yaml / desktop.yaml
	@$(PY) engine.py --gen-keys

web-build: ## Build the UI and the web server (out/renderer + out/web-server)
	$(NPM) run build
	$(NPM) run build:web-server

web: ## Run the web server that serves the UI (configs/web.yaml)
	@test -f out/web-server/index.js -a -f out/renderer/index.html || $(MAKE) --no-print-directory web-build
	$(NPM) run web

WEB_CERT_CN ?= $(shell hostname)
web-cert: ## Self-signed TLS cert for the web server (configs/tls/, WEB_CERT_CN=host)
	@mkdir -p configs/tls
	openssl req -x509 -newkey rsa:2048 -nodes -days 825 \
	  -keyout configs/tls/web.key -out configs/tls/web.crt \
	  -subj "/CN=$(WEB_CERT_CN)" -addext "subjectAltName=DNS:$(WEB_CERT_CN),DNS:localhost,IP:127.0.0.1"
	@echo "set tls.cert/tls.key in configs/web.yaml to configs/tls/web.crt / web.key"

##@ Test
smoke: $(PY) ## Pipeline smoke test (loads models; VIDEO=path.mp4 optional)
	$(PY) scripts/smoke_pipeline.py $(if $(VIDEO),--video $(VIDEO))

smoke-fast: $(PY) ## WBF unit checks only, no model load
	$(PY) scripts/smoke_pipeline.py --skip-models

check: lint smoke-fast ## Lint + fast smoke test

##@ Dataset
validate-dataset: $(PY) ## Validate YOLO dataset structure (DATA=...)
	$(PY) scripts/validate_dataset.py --data $(DATA)

auto-label: $(PY) ## Bootstrap auto-labeling (configs/auto_labeling.json)
	$(PY) scripts/auto_label_bootstrap.py

fp-review: $(PY) ## Build false-positive review CSV from review frames
	$(PY) scripts/generate_false_positive_review_set.py

synthetic-dryrun: $(PY) ## List synthetic-data prompts without generating
	$(PY) -m training.synthetic_gen --dry-run

##@ Training
train: $(PY) validate-dataset ## Fine-tune detector (DATA MODEL EPOCHS IMGSZ BATCH DEVICE NAME)
	$(PY) -m training.finetune_detector --data $(DATA) --model $(MODEL) \
	  --epochs $(EPOCHS) --imgsz $(IMGSZ) --batch $(BATCH) --device $(DEVICE) --name $(NAME)

train-custom: $(PY) validate-dataset ## Legacy scripts/train_custom_model.py with same params
	$(PY) scripts/train_custom_model.py --data $(DATA) --model $(MODEL) \
	  --epochs $(EPOCHS) --imgsz $(IMGSZ) --batch $(BATCH) --device $(DEVICE)

train-ppe: $(PY) ## Train PPE detector (training/ppe_train.py defaults)
	$(PY) -m training.ppe_train --device $(DEVICE)

export-trt: $(PY) ## Export TensorRT engine (WEIGHTS=path.pt required; INT8 default)
	@test -n "$(WEIGHTS)" || { echo "WEIGHTS=path/to/best.pt is required"; exit 1; }
	$(PY) -m training.export_tensorrt --weights $(WEIGHTS) --imgsz $(IMGSZ)

dinov2-dryrun: $(PY) ## Print the DINOv2 pretraining command
	$(PY) -m training.pretrain_dinov2 --dry-run

##@ Code quality
lint: $(PY) ## Ruff lint + TypeScript type-check (installs ruff on demand)
	@$(PY) -m ruff --version >/dev/null 2>&1 || $(PIP) install -q ruff
	$(PY) -m ruff check $(PY_SRC)
	@command -v node >/dev/null && $(NPM) run typecheck || echo "node not found; skipped TypeScript check"

typecheck: ## TypeScript type-check (main, preload, renderer)
	$(NPM) run typecheck

fmt: $(PY) ## Ruff format Python sources
	@$(PY) -m ruff --version >/dev/null 2>&1 || $(PIP) install -q ruff
	$(PY) -m ruff format $(PY_SRC)

##@ Cleanup
clean: ## Remove Python caches
	find . -path ./node_modules -prune -o -path ./$(VENV) -prune -o \
	  \( -name __pycache__ -o -name .pytest_cache -o -name .ruff_cache \) -type d -print -exec rm -rf {} +

clean-runs: ## Remove training/inference outputs (runs/, results/)
	rm -rf runs results

distclean: clean ## Also remove .venv, node_modules and the app build (out/)
	rm -rf $(VENV) node_modules out
