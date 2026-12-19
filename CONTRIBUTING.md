# Contributing to hawk²

First off, thanks for taking the time to contribute! We're **hawk²**, and we build open-source tools across an interconnected ecosystem—including **TalonLMS** (TypeScript), **LMSpec** (Rust), **Corvus** (Rust), **merlin** (Rust), **Calamus** (pure-Rust embedded database engine), and our **docs** (Antora).

Whether you're fixing a typo, reporting a bug, writing documentation, or implementing a new feature in a B+ tree, your help is appreciated.

## Table of Contents
* [Code of Conduct](#code-of-conduct)
* [How Can I Contribute?](#how-can-i-contribute)
  * [Reporting Bugs](#reporting-bugs)
  * [Suggesting Enhancements](#suggesting-enhancements)
  * [Documentation Improvements](#documentation-improvements)
  * [Pull Requests](#pull-requests)
* [Development Setup](#development-setup)
  * [Rust Repositories (LMSpec, Corvus, merlin, Calamus)](#rust-repositories-lmspec-corvus-merlin-calamus)
  * [TypeScript Repositories (TalonLMS, alula)](#typescript-repositories-talonlms-alula)
  * [Documentation (docs)](#documentation-docs)
* [Coding & Commit Guidelines](#coding--commit-guidelines)
  * [Branch Naming](#branch-naming)
  * [Commit Messages](#commit-messages)
  * [Style & Formatting](#style--formatting)
* [Review Process](#review-process)
* [Need Help?](#need-help)

---

## Code of Conduct

This project and everyone participating in it is governed by our [Code of Conduct](CODE_OF_CONDUCT.md). By participating, you are expected to uphold this code. Please report unacceptable behavior to the maintainers.

---

## How Can I Contribute?

### Reporting Bugs
Before creating a bug report, please check existing issues to see if the problem has already been reported. If not, open a new issue in the relevant repository and include:
* **A clear, descriptive title.**
* **Which repo & version/commit** you were using (e.g., `Calamus` commit SHA or `TalonLMS` branch).
* **Steps to reproduce** the behavior, as minimal as possible.
* **Expected vs. actual behavior.**
* **Logs, stack traces, or screenshots** if applicable.
* **Environment details** (OS, Rust/Node version, browser if UI-related).

### Suggesting Enhancements
Feature requests and design ideas are always welcome! When opening an enhancement issue:
* Explain the **problem** you're trying to solve or the **use case** you have in mind.
* Outline your **proposed solution** (if you have one).
* Mention any **alternatives** you considered or potential impact on compatibility with `LMSpec`.

### Documentation Improvements
Good docs make everything easier. Our documentation lives in the `docs` repository (built with Antora), alongside repo-level `README.md` files and inline code comments. Fixes for typos, unclear explanations, broken links, or missing examples are great first PRs.

### Pull Requests
1. **Fork** the repository you want to work on and clone your fork locally.
2. **Create a new branch** from `main` (see [Branch Naming](#branch-naming) below).
3. **Make your changes** and keep them focused on a single bug fix or feature.
4. **Add or update tests** whenever you change behavior—especially for core logic in `Calamus`, `LMSpec`, or `Corvus`.
5. **Run local checks** (formatting, linting, tests) before pushing.
6. **Open a Pull Request** against `main` with a clear description of what changed and why. Reference any related issues (e.g., `Closes #12`).

---

## Development Setup

Each repository may have additional instructions in its own `README.md`, so check there first. In general:

### Rust Repositories (`LMSpec`, `Corvus`, `merlin`, `Calamus`, `kestrel`)
* Install the latest stable Rust toolchain via [rustup](https://rustup.rs/).
* Common checks to run before opening a PR:
  ```bash
  cargo fmt --all -- --check
  cargo clippy --all-targets --all-features -- -D warnings
  cargo test --all
  ```
* *Note for `Calamus`:* Because `Calamus` is pre-alpha with unstable APIs and formats, please keep PRs small and well-tested—especially around transaction validation, snapshot isolation, and crash-boundary tests.

### TypeScript Repositories (`TalonLMS`, `alula`)
* Install a recent LTS version of [Node.js](https://nodejs.org/) (and the package manager specified by the repo's lockfile).
* Install dependencies and run the project's lint, build, and test scripts before pushing.

### Documentation (`docs`)
* Documentation is built with **Antora**. Preview your changes locally if possible to ensure links, headings, and AsciiDoc formatting render cleanly.

---

## Coding & Commit Guidelines

### Branch Naming
Use short, descriptive branch names prefixed with the type of work:
* `feat/short-description` – new features or enhancements
* `fix/short-description` – bug fixes
* `docs/short-description` – documentation updates
* `refactor/short-description` – code cleanup without changing behavior
* `chore/short-description` – tooling, CI, or dependency updates

### Commit Messages
We aim for clear, concise commit messages. A lightweight Conventional Commits style works best:
```text
type(scope): short summary in imperative mood
```
Examples:
* `feat(calamus): add prefix scan limit option`
* `fix(corvus): handle empty roster response from Blackbaud`
* `docs(readme): update quick start example`

Try to keep commits atomic—each commit should ideally represent one logical change so reviews and rollbacks stay easy.

### Style & Formatting
* **Rust:** Follow standard `rustfmt` conventions and address `clippy` warnings.
* **TypeScript:** Match the existing Prettier/ESLint configuration in the repo.
* **General:** Prefer clarity over cleverness, avoid unrelated refactors in feature PRs, and don't commit secrets, `.env` files, or build artifacts.

---

## Review Process
* A maintainer will review your PR as soon as we get a chance.
* We may leave feedback, ask questions, or request small changes—don't take it personally, we're just trying to keep the codebase healthy.
* Once checks pass and the PR is approved, a maintainer will merge it into `main`.

---

## Need Help?
If you're stuck, unsure where a change belongs, or want to discuss a bigger architectural idea before writing code, open an Issue or start a Discussion in the relevant repo. We're happy to help!
