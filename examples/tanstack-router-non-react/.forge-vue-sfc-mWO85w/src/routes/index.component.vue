<script setup lang="ts">
import { ref } from "vue";
import Label from "./Label.vue";
import { initial } from "../initial";
const count = ref<number>(initial);
</script>
<template><button @click="count++"><Label /> {{ count }}</button></template>
<style scoped>button { color: rgb(12, 34, 56); }</style>