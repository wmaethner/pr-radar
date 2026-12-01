//! Switching a local clone to a pull request's branch.

use std::{
    path::Path,
    process::{Command, Output, Stdio},
    sync::mpsc,
    thread,
    time::Duration,
};

use crate::{bin_path, command, gh_path, token_for};

/// Long enough for a big fetch; past this something is stuck.
const TIMEOUT: Duration = Duration::from_secs(180);

/// Switch the clone at `path` to the branch of the pull request at `url`, and return the folder
/// that now has it. A branch already checked out in the clone or one of its worktrees is returned
/// as it is. Otherwise `gh pr checkout` does the work, only if no tracked file has uncommitted
/// changes: nothing is stashed, discarded or forced. Hooks are off for PRs from forks, so
/// checking one out can't run its author's code.
#[tauri::command(async)]
pub fn checkout_pr(
    path: String,
    url: String,
    branch: String,
    fork: bool,
    account: Option<String>,
) -> Result<String, String> {
    if !is_pr_url(&url) {
        return Err("refusing to check out something that isn't a GitHub pull request URL".into());
    }
    let clone = Path::new(&path);
    if !clone.join(".git").exists() {
        return Err(format!("{path} is not a git clone"));
    }
    // A fork's branch name (often just "main") doesn't say which local branch is the PR, so
    // those always go through gh.
    if !fork {
        let worktrees = git(clone, &["worktree", "list", "--porcelain"])?;
        if let Some(dir) = worktree_on(&worktrees, &branch).filter(|d| Path::new(d).is_dir()) {
            return Ok(dir);
        }
    }
    if !git(clone, &["status", "--porcelain", "--untracked-files=no"])?.is_empty() {
        return Err(format!(
            "{path} has uncommitted changes. Commit or stash them, then try again."
        ));
    }

    let mut cmd = command(gh_path());
    cmd.args(["pr", "checkout", &url]).current_dir(clone);
    add_tool_dirs(&mut cmd);
    // Nobody can answer a prompt from here, so fail instead of waiting for one.
    cmd.env("GH_PROMPT_DISABLED", "1").env("GIT_TERMINAL_PROMPT", "0");
    // GIT_SSH_COMMAND overrides core.sshCommand, so only set it when the user has neither.
    if std::env::var_os("GIT_SSH_COMMAND").is_none() && git(clone, &["config", "--get", "core.sshCommand"]).is_err() {
        cmd.env("GIT_SSH_COMMAND", "ssh -o BatchMode=yes");
    }
    if fork {
        cmd.env("GIT_CONFIG_COUNT", "1")
            .env("GIT_CONFIG_KEY_0", "core.hooksPath")
            .env("GIT_CONFIG_VALUE_0", "/dev/null");
    }
    if let Some(user) = account.filter(|u| !u.is_empty()) {
        cmd.env("GH_TOKEN", token_for(&user)?);
    }

    let out = run_with_timeout(cmd, TIMEOUT)?;
    if out.status.success() {
        return Ok(path);
    }
    // git's multi-line "hint:" advice would bury the actual reason.
    let stderr = String::from_utf8_lossy(&out.stderr);
    let lines: Vec<&str> = stderr.lines().filter(|l| !l.starts_with("hint:")).collect();
    let mut error = lines.join("\n").trim().to_string();
    // gh switches first and updates second, so a failure can still leave the clone on the branch.
    if git(clone, &["branch", "--show-current"]).is_ok_and(|b| b == branch) {
        error.push_str(&format!(" (The clone is now on {branch}, but may not be up to date.)"));
    }
    Err(error)
}

/// Exactly `https://github.com/<owner>/<repo>/pull/<number>`.
fn is_pr_url(url: &str) -> bool {
    let Some(rest) = url.strip_prefix("https://github.com/") else {
        return false;
    };
    match rest.split('/').collect::<Vec<_>>()[..] {
        [owner, repo, "pull", number] => {
            !owner.is_empty()
                && !repo.is_empty()
                && !number.is_empty()
                && number.bytes().all(|b| b.is_ascii_digit())
        }
        _ => false,
    }
}

/// The folder in `git worktree list --porcelain` output that has `branch` checked out.
fn worktree_on(list: &str, branch: &str) -> Option<String> {
    let wanted = format!("branch refs/heads/{branch}");
    list.replace("\r\n", "\n").split("\n\n").find_map(|entry| {
        entry.lines().any(|l| l == wanted).then(|| {
            entry.lines().find_map(|l| l.strip_prefix("worktree ")).map(str::to_string)
        })?
    })
}

/// Run git in `dir` and return its trimmed output, or its error message.
fn git(dir: &Path, args: &[&str]) -> Result<String, String> {
    let mut cmd = command(bin_path("git"));
    cmd.args(args).current_dir(dir);
    add_tool_dirs(&mut cmd);
    let out = cmd.output().map_err(|e| format!("could not run git: {e}"))?;
    if out.status.success() {
        Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).trim().to_string())
    }
}

/// GUI apps on macOS get a bare PATH, which would hide Homebrew tools that git calls, such as
/// git-lfs or whatever a hook runs.
fn add_tool_dirs(cmd: &mut Command) {
    #[cfg(not(windows))]
    {
        let current = std::env::var_os("PATH").unwrap_or_default();
        let dirs = ["/opt/homebrew/bin", "/usr/local/bin"].map(std::path::PathBuf::from);
        if let Ok(path) = std::env::join_paths(dirs.into_iter().chain(std::env::split_paths(&current))) {
            cmd.env("PATH", path);
        }
    }
    #[cfg(windows)]
    let _ = cmd;
}

/// Like `Command::output`, but stops the process and everything it started after `timeout`.
fn run_with_timeout(mut cmd: Command, timeout: Duration) -> Result<Output, String> {
    cmd.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        cmd.process_group(0); // so git, started by gh, can be stopped along with it
    }
    let child = cmd.spawn().map_err(|e| format!("could not run gh: {e}"))?;
    let pid = child.id();
    let (done, result) = mpsc::channel();
    thread::spawn(move || done.send(child.wait_with_output()));
    match result.recv_timeout(timeout) {
        Ok(out) => out.map_err(|e| e.to_string()),
        Err(_) => {
            stop_tree(pid);
            Err(format!("checkout timed out after {} seconds", timeout.as_secs()))
        }
    }
}

/// SIGTERM rather than SIGKILL, so git can remove its lock files.
#[cfg(unix)]
fn stop_tree(pid: u32) {
    let _ = command("/bin/kill").args(["-TERM", "--", &format!("-{pid}")]).status();
}

#[cfg(windows)]
fn stop_tree(pid: u32) {
    let _ = command("taskkill").args(["/T", "/F", "/PID", &pid.to_string()]).status();
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{fs, path::PathBuf};

    #[test]
    fn accepts_only_pull_request_urls() {
        assert!(is_pr_url("https://github.com/acme/site/pull/5"));
        assert!(!is_pr_url("https://github.com/acme/site/pull/5/files"));
        assert!(!is_pr_url("https://github.com/acme/site/pull/x"));
        assert!(!is_pr_url("https://example.com/acme/site/pull/5"));
        assert!(!is_pr_url("--force"));
    }

    #[test]
    fn finds_the_worktree_on_a_branch() {
        let list = "worktree /code/site\nHEAD a1\nbranch refs/heads/main\n\n\
                    worktree /code/site-fix\nHEAD b2\nbranch refs/heads/fix/one\n\n\
                    worktree /code/site-old\nHEAD c3\ndetached";
        assert_eq!(worktree_on(list, "main").as_deref(), Some("/code/site"));
        assert_eq!(worktree_on(list, "fix/one").as_deref(), Some("/code/site-fix"));
        assert_eq!(worktree_on(list, "fix"), None);
    }

    /// A throwaway repo on branch `main` with one commit.
    fn repo(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("pr-radar-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        git(&dir, &["init", "-q", "-b", "main"]).unwrap();
        fs::write(dir.join("file"), "one").unwrap();
        git(&dir, &["add", "file"]).unwrap();
        git(
            &dir,
            &["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", "commit", "-qm", "one"],
        )
        .unwrap();
        dir
    }

    fn checkout(dir: &Path, branch: &str, fork: bool) -> Result<String, String> {
        let url = "https://github.com/acme/site/pull/5".to_string();
        checkout_pr(dir.to_string_lossy().into_owned(), url, branch.into(), fork, None)
    }

    #[test]
    fn returns_the_clone_when_already_on_the_branch_even_with_changes() {
        let dir = repo("current");
        fs::write(dir.join("file"), "two").unwrap();
        let found = checkout(&dir, "main", false).unwrap();
        assert_eq!(fs::canonicalize(found).unwrap(), fs::canonicalize(&dir).unwrap());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn refuses_to_switch_over_uncommitted_changes() {
        let dir = repo("dirty");
        fs::write(dir.join("file"), "two").unwrap();
        assert!(checkout(&dir, "other", false).unwrap_err().contains("uncommitted changes"));
        // A fork's branch of the same name is a different branch, so it gets no shortcut.
        assert!(checkout(&dir, "main", true).unwrap_err().contains("uncommitted changes"));
        assert_eq!(fs::read_to_string(dir.join("file")).unwrap(), "two");
        fs::remove_dir_all(dir).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn stops_a_command_and_its_children_on_timeout() {
        let marker = std::env::temp_dir().join(format!("pr-radar-timeout-{}", std::process::id()));
        let mut cmd = command("/bin/sh");
        cmd.args(["-c", &format!("(sleep 1; touch '{}') & wait", marker.display())]);
        assert!(run_with_timeout(cmd, Duration::from_millis(100)).unwrap_err().contains("timed out"));
        thread::sleep(Duration::from_millis(1500));
        assert!(!marker.exists());
    }
}
