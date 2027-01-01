FROM node:24.22.3-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 AS node
# Keep the disposable filesystem small, including on Docker's vfs driver.
RUN mkdir -p /runtime/tmp /runtime/worker && \
    cp -L --parents /usr/local/bin/node /usr/bin/timeout /bin/sh \
      $(ldd /usr/local/bin/node /usr/bin/timeout /bin/sh | awk '$2 == "=>" {print $3} $1 ~ /^\// && $2 ~ /^\(/ {print $1}' | sort -u) \
      /runtime/

FROM scratch
COPY --from=node /runtime/ /
USER 1000:1000
ENV PATH=/usr/local/bin:/usr/bin:/bin
