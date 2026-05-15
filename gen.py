#!/usr/bin/env python3

import argparse
import csv
import gc
from pathlib import Path

import pandas as pd
import torch
import whisperx

from whisperx.diarize import DiarizationPipeline
from pyannote.audio import Model
from pyannote.audio.pipelines import VoiceActivityDetection


torch.backends.cuda.matmul.allow_tf32 = True
torch.backends.cudnn.allow_tf32 = True


def ensure_three_decimal(x):
    return round(float(x), 3)


def smooth_speakers(segments):

    if len(segments) < 3:
        return segments

    for i in range(1, len(segments)-1):

        prev_spk = segments[i-1].get("speaker")
        next_spk = segments[i+1].get("speaker")

        dur = (
            segments[i]["end"]
            -
            segments[i]["start"]
        )

        if dur < 2.5:

            if prev_spk == next_spk:
                segments[i]["speaker"] = prev_spk

    return segments


def detect_overlap_regions(diarize_df):

    overlaps=[]
    segments=[]

    for _,row in diarize_df.iterrows():

        segments.append({

            "speaker":row["speaker"],
            "start":float(row["start"]),
            "end":float(row["end"])

        })

    for i in range(len(segments)):

        for j in range(i+1,len(segments)):

            a=segments[i]
            b=segments[j]

            if a["speaker"]==b["speaker"]:
                continue

            start=max(
                a["start"],
                b["start"]
            )

            end=min(
                a["end"],
                b["end"]
            )

            if end>start:

                overlaps.append({

                    "start":start,
                    "end":end,

                    "spk1":a["speaker"],
                    "spk2":b["speaker"]

                })

    return overlaps



def merge_segments(result_segments):

    rows=[]

    for seg in result_segments:

        text=(
            seg.get("text","")
            .strip()
            .replace("\n"," ")
        )

        if len(text)==0:
            continue


        speaker=seg.get(
            "speaker",
            "speaker_1"
        )

        digits="".join(
            c for c in speaker
            if c.isdigit()
        )

        if digits:
            speaker=f"speaker_{int(digits)+1}"


        rows.append({

            "start_time":
            f"{seg['start']:.3f}",

            "end_time":
            f"{seg['end']:.3f}",

            "speaker_label":
            speaker,

            "transcript":
            text

        })


    merged=[]

    for seg in rows:

        if (

            merged

            and

            merged[-1]
            ["speaker_label"]

            ==

            seg["speaker_label"]

        ):

            merged[-1]["end_time"]=(
                seg["end_time"]
            )

            merged[-1]["transcript"]+=(
                " "+seg["transcript"]
            )

        else:

            merged.append(seg)

    return merged



def main():

    parser=argparse.ArgumentParser()

    parser.add_argument(
        "-i","--input",
        required=True
    )

    parser.add_argument(
        "--device",
        default="cuda"
    )

    parser.add_argument(
        "--model",
        default="medium"
    )

    parser.add_argument(
        "--batch_size",
        type=int,
        default=16
    )

    parser.add_argument(
        "--compute_type",
        default=None
    )

    parser.add_argument(
        "--language",
        default=None
    )

    parser.add_argument(
        "--hf_token",
        default=None
    )

    parser.add_argument(
        "--diarize",
        action="store_true"
    )

    parser.add_argument(
        "--nmin",
        type=int
    )

    parser.add_argument(
        "--nmax",
        type=int
    )


    args=parser.parse_args()


    audio_path=Path(
        args.input
    )


    model=whisperx.load_model(

        args.model,

        args.device,

        compute_type=
        (
            "float16"
            if args.device=="cuda"
            else "int8"
        ),

        language=
        args.language

    )


    audio=whisperx.load_audio(
        str(audio_path)
    )


    result=model.transcribe(
        audio,
        batch_size=
        args.batch_size
    )


    model_a,metadata=(
        whisperx
        .load_align_model(

        language_code=
        result["language"],

        device=
        args.device
        )
    )


    result=whisperx.align(

        result["segments"],

        model_a,

        metadata,

        audio,

        args.device,

        return_char_alignments=False

    )


    del model_a
    gc.collect()

    if torch.cuda.is_available():
        torch.cuda.empty_cache()


    if args.diarize:

        seg_model=(
            Model.from_pretrained(

            "pyannote/segmentation-3.0",

            use_auth_token=
            args.hf_token
            )
        )


        vad_pipeline=(
            VoiceActivityDetection(
                segmentation=
                seg_model
            )
        )


        vad_pipeline.instantiate({

            "min_duration_on":0.2,
            "min_duration_off":0.2

        })


        vad=vad_pipeline(
            str(audio_path)
        )

        print("\nVAD:")
        print(vad)


        diarize_model=(
            DiarizationPipeline(

                token=
                args.hf_token,

                device=
                args.device
            )
        )


        if (

            args.nmin is not None
            and
            args.nmax is not None
            and
            args.nmin==args.nmax

        ):

            diarize_segments=(
                diarize_model(

                    audio,

                    min_speakers=
                    args.nmin,

                    max_speakers=
                    args.nmax

                )
            )

        else:

            diarize_segments=(
                diarize_model(
                    audio
                )
            )


        print(
            "\nDetected diarization:"
        )

        print(
            diarize_segments
        )


        overlaps=(
            detect_overlap_regions(
                diarize_segments
            )
        )

        print(
            "\nOverlap regions:"
        )

        for o in overlaps:

            print(

                f"{o['spk1']} + "

                f"{o['spk2']} "

                f"{o['start']:.2f}"

                f"-"

                f"{o['end']:.2f}"

            )


        result=(
            whisperx
            .assign_word_speakers(

                diarize_segments,

                result
            )
        )


        result["segments"]=(
            smooth_speakers(
                result["segments"]
            )
        )


    rows=merge_segments(
        result["segments"]
    )


    df=pd.DataFrame(rows)

    out_csv=(
        audio_path
        .with_suffix(".csv")
    )


    df.to_csv(
        out_csv,
        index=False,
        quoting=csv.QUOTE_ALL
    )


    print(
        "\nSaved:",
        out_csv
    )


if __name__=="__main__":
    main()
