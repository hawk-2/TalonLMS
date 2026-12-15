use calamus::Database;
use std::path::Path;

pub struct Store(Database);
const PLAN: &[u8] = b"demo/plan";

impl Store {
    pub fn open(path: &Path) -> Result<Self, String> {
        let db = if path.exists() {
            Database::open_file(path)
        } else {
            Database::create_file(path)
        };
        db.map(Self).map_err(|e| format!("{e:?}"))
    }
    pub fn planned(&self) -> Result<bool, String> {
        let snapshot = self.0.snapshot().map_err(|e| format!("{e:?}"))?;
        snapshot
            .tree()
            .get(PLAN)
            .map(|v| v == Some(vec![1]))
            .map_err(|e| format!("{e:?}"))
    }
    pub fn save(&self, planned: bool) -> Result<(), String> {
        let mut tx = self.0.begin().map_err(|e| format!("{e:?}"))?;
        tx.put(PLAN.to_vec(), vec![planned as u8])
            .map_err(|e| format!("{e:?}"))?;
        tx.commit().map(|_| ()).map_err(|e| format!("{e:?}"))
    }
}

#[test]
fn plan_survives_reopen() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("demo.db");
    for value in [true, false] {
        Store::open(&path).unwrap().save(value).unwrap();
        assert_eq!(Store::open(&path).unwrap().planned().unwrap(), value);
    }
}
