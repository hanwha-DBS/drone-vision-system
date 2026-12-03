# Podman-based test targets — included from Makefile.
#
# The image (Containerfile.test) holds dependencies only; the repo is
# bind-mounted at /app, so `make podman-test` always tests the working tree.
#
#   make podman-build          build the test image (once / after requirements change)
#   make podman-test           lint + fast smoke + engine ZMQ check + dataset validation
#   make podman-smoke VIDEO=clip.mp4   full pipeline on CPU with real weights
#   make podman-shell          interactive shell in the test container

PODMAN       ?= podman
TEST_IMAGE   ?= localhost/drone-vision-test:latest
PY_VERSION   ?= 3.11
CONTAINERFILE := Containerfile.test

# :Z relabels for SELinux hosts (no-op on macOS podman machine).
# hf-cache volume keeps HuggingFace downloads (SigLIP2 etc.) between runs.
PODMAN_RUN := $(PODMAN) run --rm --init \
	-v "$(CURDIR)":/app:Z \
	-v drone-vision-hf-cache:/root/.cache/huggingface \
	-w /app \
	$(PODMAN_RUN_ARGS)

.PHONY: podman-build podman-rebuild podman-test podman-lint podman-smoke-fast \
        podman-smoke podman-test-engine podman-validate-dataset podman-shell podman-clean

##@ Podman tests
podman-build: ## Build the test image (deps only, CPU torch)
	$(PODMAN) build -f $(CONTAINERFILE) --build-arg PYTHON_VERSION=$(PY_VERSION) -t $(TEST_IMAGE) .

podman-rebuild: ## Rebuild the test image without cache
	$(PODMAN) build --no-cache -f $(CONTAINERFILE) --build-arg PYTHON_VERSION=$(PY_VERSION) -t $(TEST_IMAGE) .

_podman-image:
	@$(PODMAN) image exists $(TEST_IMAGE) || $(MAKE) --no-print-directory podman-build

podman-test: _podman-image ## Run the container test suite (lint, smoke, engine, dataset)
	$(PODMAN_RUN) $(TEST_IMAGE) bash -ec '\
	  echo "== ruff (errors only)"; ruff check --select E9,F63,F7,F82 $(PY_SRC); \
	  echo "== smoke (WBF)"; python scripts/smoke_pipeline.py --skip-models; \
	  echo "== engine ZMQ"; python scripts/engine_status_check.py; \
	  echo "== dataset"; python scripts/validate_dataset.py --data $(DATA); \
	  echo "ALL PODMAN TESTS PASSED"'

podman-lint: _podman-image ## Full ruff lint inside the container
	$(PODMAN_RUN) $(TEST_IMAGE) ruff check $(PY_SRC)

podman-smoke-fast: _podman-image ## WBF checks only, no model load
	$(PODMAN_RUN) $(TEST_IMAGE) python scripts/smoke_pipeline.py --skip-models

podman-smoke: _podman-image ## Full pipeline smoke on CPU (VIDEO=path.mp4 optional)
	$(PODMAN_RUN) $(TEST_IMAGE) python scripts/smoke_pipeline.py $(if $(VIDEO),--video $(VIDEO))

podman-test-engine: _podman-image ## Start engine.py and check ping/status over ZMQ
	$(PODMAN_RUN) $(TEST_IMAGE) python scripts/engine_status_check.py

podman-validate-dataset: _podman-image ## Validate dataset structure (DATA=...)
	$(PODMAN_RUN) $(TEST_IMAGE) python scripts/validate_dataset.py --data $(DATA)

podman-shell: _podman-image ## Interactive shell in the test container
	$(PODMAN_RUN) -it $(TEST_IMAGE) bash

podman-clean: ## Remove test image and HF cache volume
	-$(PODMAN) rmi -f $(TEST_IMAGE)
	-$(PODMAN) volume rm -f drone-vision-hf-cache
