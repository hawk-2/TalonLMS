"""Bazel targets for the Bun workspace and Cargo checks."""

def _manifest(ctx):
    manifest = ctx.actions.declare_file(ctx.label.name + ".inputs")
    ctx.actions.write(manifest, "\n".join(sorted([f.short_path for f in ctx.files.srcs])) + "\n")
    return manifest

def _web_build_impl(ctx):
    manifest = _manifest(ctx)
    output = ctx.actions.declare_directory("web/dist")
    ctx.actions.run(
        executable = ctx.executable._runner,
        arguments = ["build", manifest.path, output.path],
        inputs = ctx.files.srcs + [manifest],
        outputs = [output],
        use_default_shell_env = True,
        execution_requirements = {"local": "1", "no-remote": "1"},
        mnemonic = "BunWebBuild",
    )
    return DefaultInfo(files = depset([output]))

def _workspace_test_impl(ctx):
    manifest = _manifest(ctx)
    executable = ctx.actions.declare_file(ctx.label.name + ".sh")
    frontend = ctx.file.frontend
    ctx.actions.write(
        executable,
        """#!/usr/bin/env bash
set -euo pipefail
cd "${RUNFILES_DIR:-$0.runfiles}/%s"
exec %s %s %s %s
""" % (ctx.workspace_name, ctx.file._runner.short_path, ctx.attr.mode, manifest.short_path, frontend.short_path if frontend else ""),
        is_executable = True,
    )
    return [
        DefaultInfo(
            executable = executable,
            runfiles = ctx.runfiles(files = ctx.files.srcs + [ctx.file._runner, manifest] + ([frontend] if frontend else [])),
        ),
        RunEnvironmentInfo(inherited_environment = ["PATH", "HOME", "CI", "CHROMIUM_PATH", "PLAYWRIGHT_BROWSERS_PATH", "CARGO_HOME", "RUSTUP_HOME"]),
    ]

def _source_attrs():
    return {
        "srcs": attr.label_list(allow_files = True),
        "_runner": attr.label(default = "//:tools/workspace.sh", allow_single_file = True, executable = True, cfg = "exec"),
    }

web_build = rule(implementation = _web_build_impl, attrs = _source_attrs())

workspace_test = rule(
    implementation = _workspace_test_impl,
    attrs = dict(_source_attrs(), mode = attr.string(mandatory = True), frontend = attr.label(allow_single_file = True)),
    test = True,
)
