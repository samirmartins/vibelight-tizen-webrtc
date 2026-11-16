FROM ubuntu@sha256:68ee22004a9109b44973313b02ff7b1de250f1de0f5ecb628d73f579aaff33ac
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    g++-mingw-w64-x86-64-posix binutils-mingw-w64-x86-64 cmake make perl python3 pkg-config ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /workspace
