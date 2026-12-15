// LMSpec encoding and pagination are shared with the other clients.
// Only the HTTP/2 transport and local credentials live in Rust.
use bytes::{Buf, BufMut};
use std::time::Duration;
use tonic::{
    client::Grpc,
    codec::{Codec, DecodeBuf, Decoder, EncodeBuf, Encoder},
    transport::Endpoint,
    Request, Status,
};

struct Raw;
impl Codec for Raw {
    type Encode = Vec<u8>;
    type Decode = Vec<u8>;
    type Encoder = Self;
    type Decoder = Self;
    fn encoder(&mut self) -> Self {
        Raw
    }
    fn decoder(&mut self) -> Self {
        Raw
    }
}
impl Encoder for Raw {
    type Item = Vec<u8>;
    type Error = Status;
    fn encode(&mut self, item: Vec<u8>, dst: &mut EncodeBuf<'_>) -> Result<(), Status> {
        dst.put_slice(&item);
        Ok(())
    }
}
impl Decoder for Raw {
    type Item = Vec<u8>;
    type Error = Status;
    fn decode(&mut self, src: &mut DecodeBuf<'_>) -> Result<Option<Vec<u8>>, Status> {
        Ok(Some(src.copy_to_bytes(src.remaining()).to_vec()))
    }
}

const READS: [&str; 5] = [
    "/lmspec.academic.v1.AcademicService/ListSections",
    "/lmspec.classroom.v1.ClassroomService/ListAssignments",
    "/lmspec.classroom.v1.ClassroomService/ListStudentAssignments",
    "/lmspec.classroom.v1.ClassroomService/ListSubmissions",
    "/lmspec.classroom.v1.ClassroomService/ListAnnouncements",
];

pub async fn read(source: &str, path: &str, bytes: Vec<u8>) -> Result<Vec<u8>, i32> {
    let (url, key) = match source {
        "merlin" => ("http://127.0.0.1:50052", "MERLIN_GRPC_TOKEN"),
        "corvus" => ("http://127.0.0.1:50051", "CORVUS_GRPC_TOKEN"),
        _ => return Err(3),
    };
    let method = READS.iter().copied().find(|p| *p == path).ok_or(3)?;
    let mut request = Request::new(bytes);
    if let Ok(token) = std::env::var(key) {
        request.metadata_mut().insert(
            "authorization",
            format!("Bearer {token}").parse().map_err(|_| 16)?,
        );
    }
    tokio::time::timeout(Duration::from_secs(15), async {
        let channel = Endpoint::from_static(url).connect().await.map_err(|_| 14)?;
        let mut client = Grpc::new(channel);
        client.ready().await.map_err(|_| 14)?;
        let result = client
            .unary(
                request,
                tonic::codegen::http::uri::PathAndQuery::from_static(method),
                Raw,
            )
            .await
            .map_err(|e| e.code() as i32)?;
        Ok(result.into_inner())
    })
    .await
    .map_err(|_| 4)?
}

#[tokio::test]
async fn only_known_read_calls_are_exposed() {
    assert_eq!(read("unknown", READS[0], vec![]).await, Err(3));
    assert_eq!(read("corvus", "/unrelated/Write", vec![]).await, Err(3));
}
