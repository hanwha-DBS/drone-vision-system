# Podman run / debug targets — included from Makefile. Reuses the test image
# and PODMAN_RUN from podman.mk (repo bind-mounted at /app).
#
# Full stack in podman (engine + Electron UI in one pod, UI viewed in browser):
#   make podman-start           build images if needed, start pod, open noVNC URL
#                               (alias: podman-up)
#   make podman-dev             same, UI on the electron-vite dev server (hot reload)
#   make podman-up-debug        same as podman-start, engine under debugpy (attach :5678)
#   make podman-logs / podman-status / podman-screenshot / podman-down
#
# Engine-only in podman, Electron on the host:
#   make podman-engine && make podman-app-host
#
# Other:
#   make podman-debug-script SCRIPT=scripts/smoke_pipeline.py ARGS="--video x.mp4"
#   make podman-run CMD="python -m training.finetune_detector --device cpu --epochs 1"

POD              ?= drone-vision
POD_ENGINE       := $(POD)-engine
POD_UI           := $(POD)-ui
ENGINE_CONTAINER ?= drone-vision-engine
UI_IMAGE         ?= localhost/drone-vision-ui:latest
NODE_VERSION     ?= 22
NOVNC_PORT       ?= 6080
VNC_PORT         ?= 5900
DEBUG_PORT       ?= 5678
SCREEN           ?= 1600x1000x24
OPEN             ?= 1
# Video files are passed around as absolute paths (UI file picker -> engine),
# so mount this folder read-only at the same path in every container.
MEDIA_DIR        ?= $(HOME)
# Linux node_modules mounted at /app/node_modules (masks the repo's macOS one).
# A name = podman named volume (seeded from the UI image on first use);
# a path = bind-mount a host folder, e.g. NODE_MODULES=$(CURDIR)/.podman/node_modules
NODE_MODULES     ?= drone-vision-node-modules
DEBUGPY_WAIT     ?= 1
SCRIPT           ?= scripts/smoke_pipeline.py
ARGS             ?=
CMD              ?= bash
NOVNC_URL        := http://127.0.0.1:$(NOVNC_PORT)/vnc.html?autoconnect=1&resize=scale
# UI container mode (scripts/container/ui-entrypoint.sh): start = build + run, dev = hot reload
UI_MODE          ?= start

MEDIA_MOUNT := -v "$(MEDIA_DIR)":"$(MEDIA_DIR)":ro
NODE_MOUNT  := -v "$(NODE_MODULES)":/app/node_modules$(if $(findstring /,$(NODE_MODULES)),:Z)
DEBUGPY     := python -m debugpy --listen 0.0.0.0:$(DEBUG_PORT) $(if $(filter 1,$(DEBUGPY_WAIT)),--wait-for-client)

# Standalone engine (no pod): bind all interfaces so the published port reaches it.
PODMAN_ENGINE_OPTS := -e ENGINE_BIND=0.0.0.0 -p 127.0.0.1:$(ENGINE_PORT):$(ENGINE_PORT) $(MEDIA_MOUNT)

# Waits until a container's logs contain $(2); $(1)=container name.
define wait_for_log
	@printf "waiting for $(1)..."; for i in $$(seq 1 90); do \
	  $(PODMAN) logs $(1) 2>&1 | grep -q '$(2)' && { echo " ok"; exit 0; }; \
	  $(PODMAN) container exists $(1) || { echo " exited"; exit 1; }; \
	  printf "."; sleep 1; done; echo " timed out"; exit 1
endef

.PHONY: podman-ui-build podman-ui-rebuild _podman-ui-image _podman-ui-start podman-up podman-start podman-dev podman-up-debug \
        _podman-pod podman-down podman-logs podman-ui-logs podman-status podman-screenshot \
        podman-ui-shell podman-node-check podman-npm-install podman-npm-update podman-setup podman-node-modules-reset podman-engine podman-engine-fg podman-app-host \
        podman-stop podman-exec podman-debug-script podman-run

##@ Podman full stack (engine + Electron UI)
podman-ui-build: ## Build the Electron UI image (Node, Xvfb, noVNC)
	$(PODMAN) build -f Containerfile.ui --build-arg NODE_VERSION=$(NODE_VERSION) -t $(UI_IMAGE) .

podman-ui-rebuild: ## Rebuild the UI image without cache
	$(PODMAN) build --no-cache -f Containerfile.ui --build-arg NODE_VERSION=$(NODE_VERSION) -t $(UI_IMAGE) .

_podman-ui-image:
	@$(PODMAN) image exists $(UI_IMAGE) || $(MAKE) --no-print-directory podman-ui-build

_podman-pod: _podman-image _podman-ui-image
	@$(PODMAN) container exists $(ENGINE_CONTAINER) && $(PODMAN) rm -f $(ENGINE_CONTAINER) >/dev/null || true
	@$(PODMAN) pod exists $(POD) && $(PODMAN) pod rm -f $(POD) >/dev/null || true
	$(PODMAN) pod create --name $(POD) \
	  -p 127.0.0.1:$(NOVNC_PORT):6080 -p 127.0.0.1:$(VNC_PORT):5900 \
	  -p 127.0.0.1:$(ENGINE_PORT):$(ENGINE_PORT) -p 127.0.0.1:$(DEBUG_PORT):$(DEBUG_PORT)

# Engine and UI share the pod's network namespace, so the UI reaches the
# engine on 127.0.0.1:5555 exactly like the native app does.
_podman-ui-start:
	$(PODMAN) run -d --rm --init --pod $(POD) --name $(POD_UI) --shm-size=1g \
	  -v "$(CURDIR)":/app:Z $(NODE_MOUNT) $(MEDIA_MOUNT) \
	  -e SCREEN=$(SCREEN) -e UI_MODE=$(UI_MODE) \
	  $(if $(filter dev,$(UI_MODE)),-e VITE_USE_POLLING=1) $(UI_IMAGE)
	$(call wait_for_log,$(POD_UI),noVNC)
	@echo ""; echo "  UI:      $(NOVNC_URL)"; echo "  VNC:     vnc://127.0.0.1:$(VNC_PORT)"; \
	  echo "  engine:  tcp://127.0.0.1:$(ENGINE_PORT)"; echo ""
	-@[ "$(OPEN)" = 1 ] && command -v open >/dev/null && open "$(NOVNC_URL)" || true

podman-up: _podman-pod ## Start engine + UI in a pod; UI in browser at :6080
	$(PODMAN_RUN) -d --pod $(POD) --name $(POD_ENGINE) $(MEDIA_MOUNT) $(TEST_IMAGE) python engine.py
	$(call wait_for_log,$(POD_ENGINE),READY)
	@$(MAKE) --no-print-directory _podman-ui-start

podman-start: podman-up ## Same as podman-up: build + run the app in podman (make start, no Node needed)

podman-dev: ## Like podman-start, but the UI hot-reloads on source edits (make dev, no Node needed)
	@$(MAKE) --no-print-directory podman-up UI_MODE=dev
	@echo "  dev:     edit src/ — the renderer hot-reloads; main/preload edits restart Electron"
	@echo "  logs:    make podman-ui-logs    stop: make podman-down"

podman-up-debug: _podman-pod ## Same, engine under debugpy (attach VS Code to :5678)
	$(PODMAN_RUN) -d --pod $(POD) --name $(POD_ENGINE) $(MEDIA_MOUNT) $(TEST_IMAGE) $(DEBUGPY) engine.py
	@echo "attach debugger now: VS Code -> 'Attach to engine (podman)' (127.0.0.1:$(DEBUG_PORT))"
	$(call wait_for_log,$(POD_ENGINE),READY)
	@$(MAKE) --no-print-directory _podman-ui-start

podman-down: ## Stop and remove the pod (and standalone engine)
	-$(PODMAN) pod rm -f -t 5 $(POD)
	-@$(PODMAN) rm -f $(ENGINE_CONTAINER) >/dev/null 2>&1

podman-logs: ## Follow engine logs (pod or standalone)
	@$(PODMAN) container exists $(POD_ENGINE) && $(PODMAN) logs -f $(POD_ENGINE) || $(PODMAN) logs -f $(ENGINE_CONTAINER)

podman-ui-logs: ## Follow Electron (main process) logs
	$(PODMAN) logs -f $(POD_UI)

podman-status: ## Show containers and ping the engine
	@$(PODMAN) ps -a --filter name=drone-vision --format '{{.Names}}\t{{.Status}}\t{{.Ports}}'
	@c=$$($(PODMAN) container exists $(POD_ENGINE) && echo $(POD_ENGINE) || echo $(ENGINE_CONTAINER)); \
	  $(PODMAN) exec $$c python -c "import zmq,json;s=zmq.Context().socket(zmq.REQ);s.setsockopt(zmq.RCVTIMEO,3000);s.connect('tcp://127.0.0.1:$(ENGINE_PORT)');s.send_string(json.dumps({'type':'status'}));r=json.loads(s.recv_string());print('engine:',{k:r.get(k) for k in ('status','model_loaded','model_loading','device','profile_name')})" 2>/dev/null \
	  || echo "engine not responding"

podman-screenshot: ## Save a PNG of the UI's virtual display to results/
	@mkdir -p results
	$(PODMAN) exec $(POD_UI) scrot -o /app/results/ui-screenshot.png
	@echo "saved results/ui-screenshot.png"

podman-ui-shell: ## Shell into the running UI container
	$(PODMAN) exec -it $(POD_UI) bash

podman-node-check: _podman-ui-image ## Type-check + build the Electron app with the image's Node (no display)
	$(PODMAN) run --rm -v "$(CURDIR)":/app:Z $(NODE_MOUNT) -w /app $(UI_IMAGE) \
	  sh -ec 'node --version; npm run typecheck && npm run build; \
	          node -e "require(\"zeromq\"); console.log(\"zeromq native module OK\")"'

podman-npm-install: _podman-ui-image ## npm ci into the mounted node_modules (after package changes)
	$(if $(findstring /,$(NODE_MODULES)),@mkdir -p "$(NODE_MODULES)")
	$(PODMAN) run --rm -v "$(CURDIR)":/app:Z $(NODE_MOUNT) -w /app $(UI_IMAGE) \
	  npm ci --no-audit --no-fund

# Runs in the plain Node base image, not the UI image: building the UI image
# runs `npm ci`, which fails while package-lock.json is out of sync with
# package.json — the exact state this target exists to fix. Extra arguments go
# through PKG, e.g. make podman-npm-update PKG="-D some-package".
NODE_IMAGE ?= docker.io/library/node:$(NODE_VERSION)-bookworm-slim
PKG        ?=

podman-npm-update: ## npm install in podman: syncs package-lock.json + node_modules (PKG="..." to add packages)
	$(if $(findstring /,$(NODE_MODULES)),@mkdir -p "$(NODE_MODULES)")
	$(PODMAN) run --rm -v "$(CURDIR)":/app:Z $(NODE_MOUNT) -w /app $(NODE_IMAGE) \
	  npm install --no-audit --no-fund $(PKG)
	@git diff --quiet -- package.json package-lock.json 2>/dev/null \
	  || echo "package.json / package-lock.json changed: commit them, then run 'make podman-ui-build'"

podman-setup: podman-npm-update podman-ui-build podman-build hooks ## First-time setup with podman only: Node deps, both images, git hooks

podman-node-modules-reset: ## Remove the node_modules volume (re-seeded on next run)
	$(if $(findstring /,$(NODE_MODULES)),rm -rf "$(NODE_MODULES)",-$(PODMAN) volume rm -f $(NODE_MODULES))

##@ Podman engine only / misc
podman-engine: _podman-image ## Standalone engine container in background (host :5555)
	@$(PODMAN) pod exists $(POD) && { echo "pod $(POD) is running; use 'make podman-down' first"; exit 1; } || true
	@$(PODMAN) container exists $(ENGINE_CONTAINER) && $(PODMAN) rm -f $(ENGINE_CONTAINER) >/dev/null || true
	$(PODMAN_RUN) -d --name $(ENGINE_CONTAINER) $(PODMAN_ENGINE_OPTS) $(TEST_IMAGE) python engine.py
	$(call wait_for_log,$(ENGINE_CONTAINER),READY)

podman-engine-fg: _podman-image ## Standalone engine in foreground (Ctrl-C to stop)
	$(PODMAN_RUN) -it --name $(ENGINE_CONTAINER) $(PODMAN_ENGINE_OPTS) $(TEST_IMAGE) python engine.py

podman-app-host: ## Electron on the host against the containerized engine
	ENGINE_EXTERNAL=1 $(NPM) start

podman-stop: podman-down ## Alias for podman-down

podman-exec: ## Shell into the running engine container
	@c=$$($(PODMAN) container exists $(POD_ENGINE) && echo $(POD_ENGINE) || echo $(ENGINE_CONTAINER)); \
	  $(PODMAN) exec -it $$c bash

podman-debug-script: _podman-image ## Any script under debugpy (SCRIPT=... ARGS="...")
	@echo "attach debugger to 127.0.0.1:$(DEBUG_PORT)"
	$(PODMAN_RUN) -it -p 127.0.0.1:$(DEBUG_PORT):$(DEBUG_PORT) $(MEDIA_MOUNT) \
	  $(TEST_IMAGE) $(DEBUGPY) $(SCRIPT) $(ARGS)

podman-run: _podman-image ## Run any command in the Python container (CMD="...")
	$(PODMAN_RUN) -it $(MEDIA_MOUNT) $(TEST_IMAGE) $(CMD)
