from fastapi import FastAPI
app = FastAPI(
    telemetry={
            "logs": False
        }
)


@app.get("/")
def main():
    return {"message": "Hello World"}
