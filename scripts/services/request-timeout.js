// Bound both connection time and response-body reads; keep user cancellation distinct.
export async function withRequestTimeout(task, signal, timeoutMs = 10000) {
    const controller = new AbortController();
    const abort = () => controller.abort(signal.reason);
    if (signal?.aborted) abort();
    else signal?.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(() => controller.abort(new DOMException(
        "서버 응답 시간이 초과되었습니다. 다시 시도해 주세요.", "TimeoutError",
    )), timeoutMs);
    try {
        controller.signal.throwIfAborted();
        const result = await task(controller.signal);
        controller.signal.throwIfAborted();
        return result;
    } catch (error) {
        if (controller.signal.aborted) throw controller.signal.reason;
        throw error;
    } finally {
        clearTimeout(timer);
        signal?.removeEventListener("abort", abort);
    }
}
