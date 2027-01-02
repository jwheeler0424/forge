fn main() {
    let text = "\u{e9}\u{1f680}!";
    let arithmetic_result = 6 * 7;
    println!(
        "{{\"schemaVersion\":1,\"utf8ByteLength\":{},\"arithmeticResult\":{}}}",
        text.len(),
        arithmetic_result
    );
}