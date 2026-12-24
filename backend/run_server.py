import uvicorn

from config import BACKEND_HOST, BACKEND_PORT, RELOAD


if __name__ == "__main__":
    # RELOAD=true in backend/.env restarts the server on every code change
    # while developing locally. Render never sets RELOAD, so production runs
    # a single stable worker.
    uvicorn.run("app:app", host=BACKEND_HOST, port=BACKEND_PORT, reload=RELOAD)
