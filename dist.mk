# Release packaging — included from Makefile. Builds the desktop app
# (Electron, electron-builder) and the engine (engine.py, PyInstaller) as
# native x86_64 (amd64) apps for Linux, Windows and macOS.
#
#   make dist                    everything this host can build (see dist-info)
#   make dist-desktop            desktop app for linux + win + mac
#   make dist-engine             engine for linux + win + mac
#   make dist-desktop-<os>       one OS: linux | win | mac
#   make dist-engine-<os>        one OS: linux | win | mac
#   make dist-info               where each target will build (native / podman)
#
# Each target builds natively when the host can, otherwise in podman
# (linux/amd64 images, so they work on Apple Silicon too):
#
#   target              native on            podman fallback
#   dist-desktop-linux  Linux + npm          electronuserland/builder (Node + wine)
#   dist-desktop-win    Windows + npm        same image; NSIS installer built under wine
#   dist-desktop-mac    macOS + npm          same image; unsigned .zip only (no dmg)
#   dist-engine-linux   Linux, .venv         Containerfile.engine-linux
#   dist-engine-win     Windows, .venv       Containerfile.engine-win (wine; EXPERIMENTAL)
#   dist-engine-mac     macOS, .venv         — (PyInstaller can't target macOS from a container)
#
# Override per call:  BUILD_RUNTIME=native|podman (force), BUNDLE_ENGINE=1 (put the
# engine for that OS inside the desktop package; the app then spawns it),
# ENGINE_WEIGHTS=0 (don't copy *.pt next to the engine), TORCH_INDEX=<pip index>
# (e.g. https://download.pytorch.org/whl/cu124 for a CUDA Linux/Windows engine).
#
# Output: dist/desktop/drone-vision-<ver>-<os>-x64.*   dist/engine/drone-engine-<ver>-<os>-x64[.zip|.tar.gz]

DIST_ARCH      := x64
DIST_PLATFORM  := linux/amd64
BUILD_RUNTIME  ?= auto
BUNDLE_ENGINE  ?= 0
ENGINE_WEIGHTS ?= 1
TORCH_INDEX    ?= https://download.pytorch.org/whl/cpu
DIST_VERSION   := $(shell cat VERSION 2>/dev/null)

BUILDER_IMAGE        ?= docker.io/electronuserland/builder:22-wine
ENGINE_LINUX_IMAGE   ?= localhost/drone-vision-engine-build-linux:latest
ENGINE_WIN_IMAGE     ?= localhost/drone-vision-engine-build-win:latest
# Linux x64 node_modules for packaging, kept apart from the dev volume
# (NODE_MODULES, podman-run.mk), which may hold arm64 modules on Apple Silicon.
DIST_NODE_MODULES    ?= drone-vision-dist-node-modules

# ------------------------------------------------------------- host detection
ifeq ($(OS),Windows_NT)
  HOST_OS := win
else
  _UNAME := $(shell uname -s)
  HOST_OS := $(if $(filter Darwin,$(_UNAME)),mac,$(if $(filter Linux,$(_UNAME)),linux,unknown))
endif
_UNAME_M  := $(if $(filter win,$(HOST_OS)),$(PROCESSOR_ARCHITECTURE),$(shell uname -m))
HOST_X64  := $(if $(filter x86_64 amd64 AMD64,$(_UNAME_M)),1,)
HAVE_NPM  := $(if $(shell command -v $(NPM) 2>/dev/null),1,)

# $(call dist_runtime,<os>,<needs-npm 1|empty>) -> native | podman | none
#   native when the host is <os>/x86_64 (plus npm for desktop builds), else podman.
#   macOS on Apple Silicon also counts as native: builds run under Rosetta.
dist_runtime = $(strip \
  $(if $(filter native podman,$(BUILD_RUNTIME)),$(BUILD_RUNTIME), \
  $(if $(and $(filter $(1),$(HOST_OS)),$(or $(HOST_X64),$(filter mac,$(1))),$(if $(2),$(HAVE_NPM),1)),native,podman)))

# Podman: build for amd64, repo at /app, caches in named volumes.
DIST_PODMAN := $(PODMAN) run --rm --init --platform $(DIST_PLATFORM) -v "$(CURDIR)":/app:Z -w /app

engine_out = dist/engine/drone-engine-$(DIST_VERSION)-$(1)-$(DIST_ARCH)
ENGINE_ARGS = $(if $(filter 0,$(ENGINE_WEIGHTS)),--no-weights)

.PHONY: dist dist-desktop dist-engine dist-info dist-clean \
        dist-desktop-linux dist-desktop-win dist-desktop-mac \
        dist-engine-linux dist-engine-win dist-engine-mac \
        dist-engine-images _dist-engine-linux-image _dist-engine-win-image \
        _dist-desktop-native _dist-desktop-podman

##@ Release packaging (amd64: linux / win / mac — see dist.mk)
dist: dist-engine dist-desktop ## Package desktop app + engine for linux, win and mac

dist-desktop: dist-desktop-linux dist-desktop-win dist-desktop-mac ## Desktop app for linux + win + mac

dist-engine: dist-engine-linux dist-engine-win dist-engine-mac ## Engine for linux + win + mac

dist-info: ## Show how each dist target will build on this host
	@echo "host: $(HOST_OS)/$(_UNAME_M)  npm: $(if $(HAVE_NPM),yes,no)  BUILD_RUNTIME=$(BUILD_RUNTIME)"
	@printf "  %-20s %s\n" dist-desktop-linux "$(call dist_runtime,linux,1)" \
	  dist-desktop-win "$(call dist_runtime,win,1)" dist-desktop-mac "$(call dist_runtime,mac,1)" \
	  dist-engine-linux "$(call dist_runtime,linux,)" dist-engine-win "$(call dist_runtime,win,)" \
	  dist-engine-mac "$(if $(filter mac,$(HOST_OS)),native,unavailable (needs a Mac))"

# ---------------------------------------------------------------- desktop ---
# $(1)=linux|win|mac  $(2)=electron-builder platform flag  $(3)=extra targets
define desktop_build
	$(if $(filter 1,$(BUNDLE_ENGINE)),@test -d "$(call engine_out,$(1))" || $(MAKE) --no-print-directory dist-engine-$(1))
	@echo "== desktop $(1)/x64 via $(call dist_runtime,$(1),1)"
	@$(MAKE) --no-print-directory _dist-desktop-$(call dist_runtime,$(1),1) EB_ARGS="$(2) $(3) --x64" EB_OS=$(1)
endef

dist-desktop-linux: ## Desktop app for linux x64: AppImage + tar.gz (BUNDLE_ENGINE=1 adds the engine)
	$(call desktop_build,linux,--linux)

dist-desktop-win: ## Desktop app for win x64: NSIS installer + zip (BUNDLE_ENGINE=1 adds the engine)
	$(call desktop_build,win,--win)

# In podman only the zip target works (dmg needs macOS tools).
dist-desktop-mac: ## Desktop app for mac x64: dmg + zip; zip only via podman (BUNDLE_ENGINE=1 adds the engine)
	$(call desktop_build,mac,--mac,$(if $(filter podman,$(call dist_runtime,mac,1)),zip))

EB_ENV = $(if $(filter 1,$(BUNDLE_ENGINE)),BUNDLE_ENGINE_DIR=$(call engine_out,$(EB_OS)))
EB_CMD = npx --no-install electron-builder --config electron-builder.config.cjs --publish never $(EB_ARGS)

_dist-desktop-native:
	@test -n "$(HAVE_NPM)" || { echo "npm not found: install Node, or use BUILD_RUNTIME=podman"; exit 1; }
	$(NPM) ci --no-audit --no-fund
	$(NPM) run build
	$(EB_ENV) $(EB_CMD)

_dist-desktop-podman:
	$(DIST_PODMAN) \
	  -v $(DIST_NODE_MODULES):/app/node_modules \
	  -v drone-vision-electron-cache:/root/.cache/electron \
	  -v drone-vision-electron-builder-cache:/root/.cache/electron-builder \
	  $(if $(EB_ENV),-e $(EB_ENV)) -e ELECTRON_CACHE=/root/.cache/electron \
	  $(BUILDER_IMAGE) bash -ec '\
	    npm ci --no-audit --no-fund; \
	    npm run build; \
	    $(EB_CMD)'

# ----------------------------------------------------------------- engine ---
dist-engine-images: _dist-engine-linux-image _dist-engine-win-image ## (Re)build the engine build images

_dist-engine-linux-image:
	$(PODMAN) build --platform $(DIST_PLATFORM) -f Containerfile.engine-linux \
	  --build-arg PYTHON_VERSION=$(PY_VERSION) --build-arg TORCH_INDEX=$(TORCH_INDEX) -t $(ENGINE_LINUX_IMAGE) .

_dist-engine-win-image:
	$(PODMAN) build --platform $(DIST_PLATFORM) -f Containerfile.engine-win \
	  --build-arg TORCH_INDEX=$(TORCH_INDEX) -t $(ENGINE_WIN_IMAGE) .

# Native: PyInstaller in the project venv (installed on demand).
define engine_native
	@$(PIP) show pyinstaller >/dev/null 2>&1 || $(PIP) install "pyinstaller>=6.10" "pyinstaller-hooks-contrib>=2024.8"
	$(1) $(PY) scripts/build_engine.py --os $(2) $(ENGINE_ARGS)
endef

dist-engine-linux: ## Engine for linux x64 (PyInstaller; podman unless on Linux)
ifeq ($(call dist_runtime,linux,),native)
	$(MAKE) --no-print-directory install-py
	$(call engine_native,,linux)
else
	@$(PODMAN) image exists $(ENGINE_LINUX_IMAGE) || $(MAKE) --no-print-directory _dist-engine-linux-image
	$(DIST_PODMAN) $(ENGINE_LINUX_IMAGE) python scripts/build_engine.py --os linux $(ENGINE_ARGS)
endif

dist-engine-win: ## Engine for win x64 (PyInstaller; wine in podman unless on Windows — experimental)
ifeq ($(call dist_runtime,win,),native)
	$(MAKE) --no-print-directory install-py
	$(call engine_native,,win)
else
	@echo "note: Windows engine under wine is experimental; a native build on Windows is more reliable"
	@$(PODMAN) image exists $(ENGINE_WIN_IMAGE) || $(MAKE) --no-print-directory _dist-engine-win-image
	$(DIST_PODMAN) $(ENGINE_WIN_IMAGE) wine python scripts/build_engine.py --os win $(ENGINE_ARGS)
endif

# On Apple Silicon the venv must be x86_64 (e.g. PY_BOOT="arch -x86_64 /usr/local/bin/python3")
# and torch for macOS x86_64 stops at 2.2.x; build_engine.py checks the arch.
dist-engine-mac: ## Engine for mac x64 (PyInstaller; must run on a Mac)
ifeq ($(HOST_OS),mac)
	$(MAKE) --no-print-directory install-py
	$(call engine_native,$(if $(HOST_X64),,arch -x86_64),mac)
else
	@echo "dist-engine-mac: PyInstaller can't build macOS apps from $(HOST_OS) — run it on a Mac"; exit 1
endif

dist-clean: ## Remove dist/ and PyInstaller work files (build/pyinstaller)
	rm -rf dist build/pyinstaller
	-$(PODMAN) volume rm -f $(DIST_NODE_MODULES) 2>/dev/null
